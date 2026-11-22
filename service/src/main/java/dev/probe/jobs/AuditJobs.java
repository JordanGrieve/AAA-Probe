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

/**
 * Every query on the {@code audits} table, in hand-written SQL: the API's inserts and reads,
 * and the worker's queue. Nothing else in the code base writes SQL.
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

    private final JdbcClient db;
    private final Duration lease;
    private final int maxAttempts;
    private final Duration cacheWindow;

    public AuditJobs(
            JdbcClient db,
            @Value("${probe.worker.lease}") Duration lease,
            @Value("${probe.worker.max-attempts}") int maxAttempts,
            @Value("${probe.api.cache-window}") Duration cacheWindow) {
        this.db = db;
        this.lease = lease;
        this.maxAttempts = maxAttempts;
        this.cacheWindow = cacheWindow;
    }

    /** How long a claim lasts before another worker may take the audit over. */
    public Duration lease() {
        return lease;
    }

    // ---- The API's side -------------------------------------------------------------------

    /** An audit's id and status: the body of a POST's answer. */
    public record Submitted(UUID id, String status) {}

    /**
     * The newest audit of this URL created within the cache window that has not failed, if any.
     * Queued and running ones count too, so pressing Scan twice never starts a second browser.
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
                .query((rs, row) -> new Submitted(rs.getObject("id", UUID.class), rs.getString("status")))
                .optional();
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
     * The screenshot's bytes are not loaded here; {@code hasScreenshot} says whether there are any.
     */
    public record Audit(UUID id, String url, String status, String stage, Instant createdAt, Instant finishedAt,
            String failureCode, String failureMessage, String report, boolean hasScreenshot, int attemptCount) {}

    public Optional<Audit> find(UUID id) {
        return db.sql("""
                SELECT id, url, status, stage, created_at, finished_at, failure_code, failure_message,
                       report::text AS report, screenshot IS NOT NULL AS has_screenshot, attempt_count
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
                        rs.getInt("attempt_count")))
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
     * it, and does nothing if another worker has since taken the audit over.
     */
    public record Claim(UUID id, String url, int attempt, UUID token) {}

    /**
     * Takes the oldest audit that is waiting, or whose worker's lease has run out (that worker
     * is presumed dead), and leases it to the caller. Empty when there is nothing to do.
     *
     * <p>{@code FOR UPDATE SKIP LOCKED} is what lets several workers share one queue: the
     * inner SELECT locks the row it picks, and a row another worker has already locked is
     * skipped rather than waited for. So two workers never get the same audit, and neither
     * waits for the other. The UPDATE then marks it running in the same statement.
     */
    public Optional<Claim> claim() {
        deadLetterExhausted();
        UUID token = UUID.randomUUID();
        return db.sql("""
                UPDATE audits
                SET status = 'running', stage = NULL, attempt_count = attempt_count + 1,
                    lease_token = :token, lease_until = now() + :leaseMillis * interval '1 millisecond',
                    started_at = now()
                WHERE id = (
                    SELECT id FROM audits
                    WHERE status = 'queued' OR (status = 'running' AND lease_until < now())
                    ORDER BY created_at, id
                    LIMIT 1
                    FOR UPDATE SKIP LOCKED)
                RETURNING id, url, attempt_count
                """)
                .param("token", token)
                .param("leaseMillis", lease.toMillis())
                .query((rs, row) -> new Claim(rs.getObject("id", UUID.class), rs.getString("url"),
                        rs.getInt("attempt_count"), token))
                .optional();
    }

    /**
     * The dead-letter step: an audit whose lease ran out on its last allowed attempt has
     * crashed or hung a worker that many times, so it fails instead of being tried again.
     */
    private void deadLetterExhausted() {
        db.sql("""
                UPDATE audits
                SET status = 'failed', stage = NULL, failure_code = 'internal', failure_message = :message,
                    finished_at = now(), lease_token = NULL, lease_until = NULL
                WHERE status = 'running' AND lease_until < now() AND attempt_count >= :maxAttempts
                """)
                .param("message", INTERNAL_MESSAGE)
                .param("maxAttempts", maxAttempts)
                .update();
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

    /** Stores the result. {@code reportJson} is the report as JSON text; {@code jpeg} may be null. */
    public boolean finish(Claim claim, String reportJson, byte[] jpeg) {
        return db.sql("""
                UPDATE audits
                SET status = 'done', stage = NULL, report = CAST(:report AS jsonb), screenshot = :screenshot,
                    finished_at = now(), lease_token = NULL, lease_until = NULL
                WHERE id = :id AND lease_token = :token
                """)
                .param("report", reportJson)
                .param("screenshot", jpeg)
                .param("id", claim.id())
                .param("token", claim.token())
                .update() == 1;
    }

    /** Ends the audit as failed, for good: no retry. */
    public boolean fail(Claim claim, FailureCode code, String message) {
        return db.sql("""
                UPDATE audits
                SET status = 'failed', stage = NULL, failure_code = :code, failure_message = :message,
                    finished_at = now(), lease_token = NULL, lease_until = NULL
                WHERE id = :id AND lease_token = :token
                """)
                .param("code", code.code())
                .param("message", message)
                .param("id", claim.id())
                .param("token", claim.token())
                .update() == 1;
    }

    /**
     * After an unexpected error: back in the queue if attempts remain, otherwise failed as
     * internal (the dead-letter state).
     */
    public boolean retryOrFail(Claim claim) {
        if (claim.attempt() >= maxAttempts) {
            return fail(claim, FailureCode.INTERNAL, INTERNAL_MESSAGE);
        }
        return db.sql("""
                UPDATE audits SET status = 'queued', stage = NULL, lease_token = NULL, lease_until = NULL
                WHERE id = :id AND lease_token = :token
                """)
                .param("id", claim.id())
                .param("token", claim.token())
                .update() == 1;
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime time = rs.getObject(column, OffsetDateTime.class);
        return time == null ? null : time.toInstant();
    }
}
