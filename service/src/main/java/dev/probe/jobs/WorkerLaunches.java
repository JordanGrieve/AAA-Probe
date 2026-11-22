package dev.probe.jobs;

import java.time.Duration;
import java.util.Optional;
import java.util.UUID;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Decides whether starting one more worker would help, so that the launcher never starts a storm
 * of them (the {@code worker_launches} table).
 *
 * <p>A worker takes 10 to 30 seconds to start and then drains the whole queue, so most
 * submissions need no new worker: one already starting, or already running, will reach their
 * audit. A worker that has been asked for but has not started yet is "pending". One more is
 * started only when both are true:
 * <ul>
 *   <li>there are more audits waiting than pending workers (each pending worker will take at
 *       least one), and</li>
 *   <li>running audits plus pending workers are fewer than {@code probe.worker.max-running}, the
 *       global cap on browsers (S2). A worker started beyond the cap would claim nothing and
 *       exit, so it would only cost money.</li>
 * </ul>
 * The decision and the record of the new pending worker happen in one transaction under the
 * same advisory lock as {@link AuditJobs#claim()}, so two API instances deciding at once, or a
 * worker claiming meanwhile, cannot both see room for the same last worker.
 */
@Repository
@Profile({"api", "worker"})
public class WorkerLaunches {

    private final JdbcClient db;
    private final TransactionTemplate transaction;

    public WorkerLaunches(JdbcClient db, TransactionTemplate transaction) {
        this.db = db;
        this.transaction = transaction;
    }

    /**
     * Records one more pending worker and returns its id, if starting one would help (see the
     * class comment). Empty means "don't start one". A pending worker that has not started after
     * {@code startGrace} is presumed lost (Cloud Run did not start it) and no longer counts.
     */
    public Optional<UUID> reserve(Duration startGrace, int maxRunning) {
        return transaction.execute(status -> {
            db.sql("SELECT pg_advisory_xact_lock(:key)").param("key", AuditJobs.CLAIM_LOCK).query().listOfRows();
            db.sql("DELETE FROM worker_launches WHERE launched_at < now() - :graceMillis * interval '1 millisecond'")
                    .param("graceMillis", startGrace.toMillis())
                    .update();
            Counts counts = db.sql("""
                    SELECT (SELECT count(*) FROM worker_launches) AS pending,
                           (SELECT count(*) FROM audits WHERE status = 'queued') AS queued,
                           (SELECT count(*) FROM audits WHERE status = 'running' AND lease_until >= now()) AS running
                    """)
                    .query((rs, row) -> new Counts(rs.getLong("pending"), rs.getLong("queued"), rs.getLong("running")))
                    .single();
            if (counts.pending() >= counts.queued() || counts.running() + counts.pending() >= maxRunning) {
                return Optional.<UUID>empty();
            }
            UUID id = UUID.randomUUID();
            db.sql("INSERT INTO worker_launches (id) VALUES (:id)").param("id", id).update();
            return Optional.of(id);
        });
    }

    private record Counts(long pending, long queued, long running) {}

    /** Forgets a pending worker that could not be started (the request to Cloud Run failed). */
    public void cancel(UUID id) {
        db.sql("DELETE FROM worker_launches WHERE id = :id").param("id", id).update();
    }

    /**
     * Called by a worker as it starts: one pending worker is no longer pending. Any one will do,
     * the oldest first; which worker was started for which submission does not matter.
     */
    public void started() {
        db.sql("""
                DELETE FROM worker_launches
                WHERE id = (SELECT id FROM worker_launches ORDER BY launched_at, id LIMIT 1 FOR UPDATE SKIP LOCKED)
                """)
                .update();
    }

    /** How many workers are pending. For tests and logs. */
    public long pending() {
        return db.sql("SELECT count(*) FROM worker_launches").query(Long.class).single();
    }
}
