package dev.probe.jobs;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.Optional;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Every query on the {@code audits} table, in hand-written SQL: the API's inserts and reads,
 * and the worker's queue. Nothing outside this package writes SQL; the rate limit's table has
 * its own class, {@link RateLimits}.
 *
 * <p>{@link JdbcClient} is Spring's thin layer over JDBC (Java's standard database API).
 * {@code :name} in the SQL is a named parameter, filled by {@code .param("name", value)};
 * values never go into the SQL text, so there is no SQL injection. Each call runs as its own
 * transaction unless the caller has opened one.
 *
 * <p>{@code @Repository} is {@code @Component} for classes that talk to a database.
 */
@Repository
@Profile({"api", "worker"})
public class AuditJobs {

    /**
     * The key of the Postgres advisory lock that makes claims take turns (see {@link #claim()}).
     * Any number agreed by every worker; this one spells "PROBE" in letters' positions.
     */
    static final long CLAIM_LOCK = 16_18_15_02_05L;

    private final JdbcClient db;
    private final TransactionTemplate transaction;
    private final Duration lease;
    private final int maxAttempts;
    private final int maxRunning;
    private final Duration cacheWindow;

    public AuditJobs(
            JdbcClient db,
            TransactionTemplate transaction,
            @Value("${probe.worker.lease}") Duration lease,
            @Value("${probe.worker.max-attempts}") int maxAttempts,
            @Value("${probe.worker.max-running}") int maxRunning,
            @Value("${probe.api.cache-window}") Duration cacheWindow) {
        this.db = db;
        this.transaction = transaction;
        this.lease = lease;
        this.maxAttempts = maxAttempts;
        this.maxRunning = maxRunning;
        this.cacheWindow = cacheWindow;
    }

    /** How long a claim lasts before another worker may take the audit over. */
    public Duration lease() {
        return lease;
    }

    // ---- The API's side -------------------------------------------------------------------

    /**
     * The body of a POST's answer: the audit's id and status, and the check it starts when more
     * than one page was asked for ({@link Checks}), or null.
     */
    public record Submitted(UUID id, String status, UUID check) {}

    /**
     * The newest audit of this URL created within the cache window that has not failed, if any.
     * Queued and running ones count too, so pressing Scan twice never starts a second browser.
     * A page scanned as part of a check counts too: it is the same page's scan.
     */
    public Optional<Submitted> recent(String url) {
        return db.sql("""
                SELECT id, status FROM audits
                WHERE url = :url
                  AND status <> 'failed'
                  AND created_at > now() - :windowMillis * interval '1 millisecond'
                ORDER BY created_at DESC
                LIMIT 1
                """)
                .param("url", url)
                .param("windowMillis", cacheWindow.toMillis())
                .query((rs, row) -> new Submitted(rs.getObject("id", UUID.class), rs.getString("status"), null))
                .optional();
    }

    /** How many audits are waiting for a worker. The API refuses new ones above probe.api.max-queued. */
    public long queued() {
        return db.sql("SELECT count(*) FROM audits WHERE status = 'queued'").query(Long.class).single();
    }

    /** Queues a new audit and returns its id. */
    public UUID insert(String url) {
        UUID id = UUID.randomUUID();
        db.sql("INSERT INTO audits (id, url, status) VALUES (:id, :url, 'queued')")
                .param("id", id)
                .param("url", url)
                .update();
        return id;
    }

    /**
     * One audit as the API shows it. {@code report} is the stored JSON text, or null.
     * The screenshots' bytes are not loaded here; {@code hasScreenshot} and
     * {@code hasReflowScreenshot} say whether there are any.
     */
    public record Audit(UUID id, String url, String status, String stage, Instant createdAt, Instant finishedAt,
            String failureCode, String failureMessage, String report, boolean hasScreenshot,
            boolean hasReflowScreenshot, int attemptCount) {}

    public Optional<Audit> find(UUID id) {
        return db.sql("""
                SELECT id, url, status, stage, created_at, finished_at, failure_code, failure_message,
                       report::text AS report, screenshot IS NOT NULL AS has_screenshot,
                       reflow_screenshot IS NOT NULL AS has_reflow_screenshot, attempt_count
                FROM audits WHERE id = :id
                """)
                .param("id", id)
                .query((rs, row) -> new Audit(
                        rs.getObject("id", UUID.class),
                        rs.getString("url"),
                        rs.getString("status"),
                        rs.getString("stage"),
                        instant(rs, "created_at"),
                        instant(rs, "finished_at"),
                        rs.getString("failure_code"),
                        rs.getString("failure_message"),
                        rs.getString("report"),
                        rs.getBoolean("has_screenshot"),
                        rs.getBoolean("has_reflow_screenshot"),
                        rs.getInt("attempt_count")))
                .optional();
    }

    /** The size in bytes of the main screenshot, without reading it. Empty if there is none. */
    public Optional<Long> screenshotSize(UUID id) {
        return db.sql("SELECT octet_length(screenshot) FROM audits WHERE id = :id AND screenshot IS NOT NULL")
                .param("id", id)
                .query(Long.class)
                .optional();
    }

    /** The size in bytes of the reflow check's screenshot, without reading it. Empty if there is none. */
    public Optional<Long> reflowScreenshotSize(UUID id) {
        return db.sql("SELECT octet_length(reflow_screenshot) FROM audits WHERE id = :id AND reflow_screenshot IS NOT NULL")
                .param("id", id)
                .query(Long.class)
                .optional();
    }

    /** The reflow check's JPEG, 320 pixels wide. Empty if there is no such audit or it has none. */
    public Optional<byte[]> reflowScreenshot(UUID id) {
        return db.sql("SELECT reflow_screenshot FROM audits WHERE id = :id AND reflow_screenshot IS NOT NULL")
                .param("id", id)
                .query((rs, row) -> rs.getBytes("reflow_screenshot"))
                .optional();
    }

    /** The JPEG of a finished audit. Empty if there is no such audit or it has no screenshot yet. */
    public Optional<byte[]> screenshot(UUID id) {
        return db.sql("SELECT screenshot FROM audits WHERE id = :id AND screenshot IS NOT NULL")
                .param("id", id)
                .query((rs, row) -> rs.getBytes("screenshot"))
                .optional();
    }

    // ---- The worker's side: the queue ------------------------------------------------------

    /**
     * An audit a worker has claimed. {@code token} proves the claim: every later update names
     * it, and does nothing if another worker has since taken the audit over. {@code checkId} is
     * the check it is a page of, or null; then {@code checkPosition} is its place there (0 for
     * the address given) and {@code checkPages} how many pages the check asked for.
     */
    public record Claim(UUID id, String url, int attempt, UUID token, UUID checkId, int checkPosition, int checkPages) {

        /** The first page of a check: its worker finds and queues the others ({@link Checks#finishFirstPage}). */
        public boolean firstOfCheck() {
            return checkId != null && checkPosition == 0;
        }
    }

    /**
     * Takes the oldest audit that is waiting, or whose worker's lease has run out (that worker
     * is presumed dead), and leases it to the caller. Empty when there is nothing to do.
     *
     * <p>{@code FOR UPDATE SKIP LOCKED} is what lets several workers share one queue: the
     * inner SELECT locks the row it picks, and a row another worker has already locked is
     * skipped rather than waited for. So two workers never get the same audit, and neither
     * waits for the other. The UPDATE then marks it running in the same statement.
     *
     * <p><b>The global cap on browsers</b> ({@code probe.worker.max-running}): nothing is claimed
     * while that many audits are running with a live lease, however many workers there are. A
     * count followed by a claim is a race (two workers could both count three of four and both
     * claim), so claims take turns: each runs in a transaction that first takes one Postgres
     * advisory lock, which the next claimer waits for until this one commits. A claim takes a few
     * milliseconds, so the wait is short. Rows other transactions have locked for other reasons
     * are still skipped, not waited for.
     *
     * <p>Empty when the queue is empty or the cap is reached. A worker that gets nothing exits;
     * the audits still waiting are claimed by the workers that are running, each of which keeps
     * claiming until it gets nothing.
     */
    public Optional<Claim> claim() {
        return transaction.execute(status -> {
            // Held until this transaction commits. A plain SELECT runs a function in SQL.
            db.sql("SELECT pg_advisory_xact_lock(:key)").param("key", CLAIM_LOCK).query().listOfRows();
            deadLetterExhausted();
            UUID token = UUID.randomUUID();
            // An audit taken over from a worker that died ("running" with its lease run out):
            // that attempt's time is added to the month's worker time here, since its worker
            // never said it ended. picked keeps the row as it was before this claim.
            return db.sql("""
                    WITH picked AS (
                        SELECT id, status AS was_status, started_at AS was_started FROM audits
                        WHERE status = 'queued' OR (status = 'running' AND lease_until < now())
                        ORDER BY created_at, id
                        LIMIT 1
                        FOR UPDATE SKIP LOCKED
                    ), claimed AS (
                        UPDATE audits a
                        SET status = 'running', stage = NULL, attempt_count = attempt_count + 1,
                            lease_token = :token, lease_until = now() + :leaseMillis * interval '1 millisecond',
                            started_at = now()
                        FROM picked
                        WHERE a.id = picked.id
                          AND (SELECT count(*) FROM audits WHERE status = 'running' AND lease_until >= now()) < :maxRunning
                        RETURNING a.id, a.url, a.attempt_count, a.check_id, a.check_position, picked.was_status,
                                  picked.was_started AS started_at
                    ), spent AS (
                        %s FROM claimed WHERE was_status = 'running' %s
                    )
                    SELECT claimed.id, claimed.url, attempt_count, check_id, check_position, checks.pages
                    FROM claimed LEFT JOIN checks ON checks.id = claimed.check_id
                    """.formatted(ADD_WORKER_TIME, ADD_WORKER_TIME_ON_CONFLICT))
                    .param("token", token)
                    .param("leaseMillis", lease.toMillis())
                    .param("maxRunning", maxRunning)
                    .param("workerSeconds", RateLimits.MONTH_WORKER_SECONDS)
                    .query((rs, row) -> new Claim(rs.getObject("id", UUID.class), rs.getString("url"),
                            rs.getInt("attempt_count"), token, rs.getObject("check_id", UUID.class),
                            rs.getInt("check_position"), rs.getInt("pages")))
                    .optional();
        });
    }

    /**
     * The dead-letter step: an audit whose lease ran out on its last allowed attempt has
     * crashed or hung a worker that many times, so it fails instead of being tried again.
     */
    private void deadLetterExhausted() {
        endAttempts("""
                UPDATE audits
                SET status = 'failed', stage = NULL, failure_code = 'internal', failure_message = :message,
                    finished_at = now(), lease_token = NULL, lease_until = NULL
                WHERE status = 'running' AND lease_until < now() AND attempt_count >= :maxAttempts
                """)
                .param("message", INTERNAL_MESSAGE)
                .param("maxAttempts", maxAttempts)
                .query(Integer.class)
                .single();
    }

    /** Shown for every internal failure; the details go to the log, not to the visitor. */
    public static final String INTERNAL_MESSAGE = "Something went wrong in the scanner. Try again in a few minutes.";

    /** Records how far a running audit has got. False if the claim is no longer this worker's. */
    public boolean stage(Claim claim, String stage) {
        return db.sql("UPDATE audits SET stage = :stage WHERE id = :id AND lease_token = :token")
                .param("stage", stage)
                .param("id", claim.id())
                .param("token", claim.token())
                .update() == 1;
    }

    /** Stores the result, with no reflow screenshot. */
    public boolean finish(Claim claim, String reportJson, byte[] jpeg) {
        return finish(claim, reportJson, jpeg, null);
    }

    /**
     * Stores the result. {@code reportJson} is the report as JSON text; {@code jpeg} (the main
     * screenshot) and {@code reflowJpeg} (the reflow check's, 320 pixels wide) may be null.
     */
    public boolean finish(Claim claim, String reportJson, byte[] jpeg, byte[] reflowJpeg) {
        return endAttempts("""
                UPDATE audits
                SET status = 'done', stage = NULL, report = CAST(:report AS jsonb), screenshot = :screenshot,
                    reflow_screenshot = :reflow, finished_at = now(), lease_token = NULL, lease_until = NULL
                WHERE id = :id AND lease_token = :token
                """)
                .param("report", reportJson)
                .param("screenshot", jpeg)
                .param("reflow", reflowJpeg)
                .param("id", claim.id())
                .param("token", claim.token())
                .query(Integer.class)
                .single() == 1;
    }

    /** Ends the audit as failed, for good: no retry. */
    public boolean fail(Claim claim, FailureCode code, String message) {
        return endAttempts("""
                UPDATE audits
                SET status = 'failed', stage = NULL, failure_code = :code, failure_message = :message,
                    finished_at = now(), lease_token = NULL, lease_until = NULL
                WHERE id = :id AND lease_token = :token
                """)
                .param("code", code.code())
                .param("message", message)
                .param("id", claim.id())
                .param("token", claim.token())
                .query(Integer.class)
                .single() == 1;
    }

    /**
     * After an unexpected error: back in the queue if attempts remain, otherwise failed as
     * internal (the dead-letter state).
     */
    public boolean retryOrFail(Claim claim) {
        if (claim.attempt() >= maxAttempts) {
            return fail(claim, FailureCode.INTERNAL, INTERNAL_MESSAGE);
        }
        return endAttempts("""
                UPDATE audits SET status = 'queued', stage = NULL, lease_token = NULL, lease_until = NULL
                WHERE id = :id AND lease_token = :token
                """)
                .param("id", claim.id())
                .param("token", claim.token())
                .query(Integer.class)
                .single() == 1;
    }

    /**
     * Adds the time of each attempt in the CTE before it (its rows' started_at) to this month's
     * worker time, which the API's monthly budget reads (probe.api.monthly-worker-time): from the
     * claim to now, but no longer than the lease, since an attempt whose lease ran out was over
     * by then. Rounded to the nearest second.
     */
    private static final String ADD_WORKER_TIME = """
            INSERT INTO rate_limits AS r (client, window_start, count)
            SELECT :workerSeconds, %s,
                   coalesce(sum(round(extract(epoch FROM least(now() - started_at,
                       :leaseMillis * interval '1 millisecond')))), 0)::integer""".formatted(RateLimits.MONTH_START);
    /** No row when no attempt ended; otherwise added to the month's count. */
    private static final String ADD_WORKER_TIME_ON_CONFLICT = "HAVING count(*) > 0"
            + " ON CONFLICT (client, window_start) DO UPDATE SET count = r.count + EXCLUDED.count";

    /**
     * Runs an UPDATE that ends attempts (finished, failed, put back in the queue, dead-lettered)
     * and, in the same statement, adds their time to this month's worker time. The caller adds
     * its parameters and reads one integer: how many audits the UPDATE changed.
     */
    private JdbcClient.StatementSpec endAttempts(String update) {
        return db.sql("""
                WITH ended AS (
                    %s RETURNING started_at
                ), spent AS (
                    %s FROM ended %s
                )
                SELECT count(*)::integer FROM ended
                """.formatted(update.strip(), ADD_WORKER_TIME, ADD_WORKER_TIME_ON_CONFLICT))
                .param("workerSeconds", RateLimits.MONTH_WORKER_SECONDS)
                .param("leaseMillis", lease.toMillis());
    }

    /**
     * Retention: deletes audits that finished (done or failed) more than {@code keep} ago, with
     * their reports and screenshots. Queued and running ones are never deleted, however old.
     * Their permalinks then answer 404, which the viewer explains.
     *
     * @return how many were deleted
     */
    public int deleteFinishedBefore(Duration keep) {
        return db.sql("""
                DELETE FROM audits
                WHERE status IN ('done', 'failed')
                  AND finished_at < now() - :keepMillis * interval '1 millisecond'
                """)
                .param("keepMillis", keep.toMillis())
                .update();
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime time = rs.getObject(column, OffsetDateTime.class);
        return time == null ? null : time.toInstant();
    }
}
