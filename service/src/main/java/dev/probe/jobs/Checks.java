package dev.probe.jobs;

import java.net.URI;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.Duration;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Every query on the {@code checks} table: a submission that scans more than one page of a site.
 * Its first page is queued with it ({@link #insert}); the others are queued by the worker that
 * scanned the first, in the same transaction that stores that page's result
 * ({@link #finishFirstPage}), so a check never ends up with its first page done and the rest
 * never looked for.
 */
@Repository
@Profile({"api", "worker"})
public class Checks {

    private final JdbcClient db;
    private final TransactionTemplate transaction;
    private final RateLimits limits;
    private final Duration cacheWindow;

    public Checks(JdbcClient db, TransactionTemplate transaction, RateLimits limits,
            @Value("${probe.api.cache-window}") Duration cacheWindow) {
        this.db = db;
        this.transaction = transaction;
        this.limits = limits;
        this.cacheWindow = cacheWindow;
    }

    // ---- The API's side -------------------------------------------------------------------

    /**
     * Queues a check of {@code pages} pages starting at {@code url}: the check and its first page,
     * together. The other pages are found and queued once the first has been scanned.
     */
    public AuditJobs.Submitted insert(String url, int pages) {
        UUID check = UUID.randomUUID();
        UUID first = UUID.randomUUID();
        transaction.executeWithoutResult(status -> {
            db.sql("INSERT INTO checks (id, url, pages) VALUES (:id, :url, :pages)")
                    .param("id", check)
                    .param("url", url)
                    .param("pages", pages)
                    .update();
            db.sql("""
                    INSERT INTO audits (id, url, status, check_id, check_position)
                    VALUES (:id, :url, 'queued', :check, 0)
                    """)
                    .param("id", first)
                    .param("url", url)
                    .param("check", check)
                    .update();
        });
        return new AuditJobs.Submitted(first, "queued", check);
    }

    /**
     * The newest check of this address, of this many pages, created within the cache window
     * whose first page has not failed, if any: asking again within the hour starts nothing.
     */
    public Optional<AuditJobs.Submitted> recent(String url, int pages) {
        return db.sql("""
                SELECT a.id, a.status, c.id AS check_id FROM checks c
                JOIN audits a ON a.check_id = c.id AND a.check_position = 0
                WHERE c.url = :url
                  AND c.pages = :pages
                  AND a.status <> 'failed'
                  AND c.created_at > now() - :windowMillis * interval '1 millisecond'
                ORDER BY c.created_at DESC
                LIMIT 1
                """)
                .param("url", url)
                .param("pages", pages)
                .param("windowMillis", cacheWindow.toMillis())
                .query((rs, row) -> new AuditJobs.Submitted(rs.getObject("id", UUID.class), rs.getString("status"),
                        rs.getObject("check_id", UUID.class)))
                .optional();
    }

    /**
     * One page of a check, as the API lists it. The report is read from the audit itself.
     *
     * @param beingScanned whether a worker holds it now: false for a running page whose worker was lost
     */
    public record Page(UUID id, String url, int position, String status, String stage, boolean beingScanned,
            Instant createdAt, Instant finishedAt, String failureCode, String failureMessage) {}

    /**
     * A check and its pages, in their order. {@code foundIn} and {@code stoppedBy} are null until
     * the first page's worker has looked (and for good if the first page failed).
     */
    public record Check(UUID id, String url, int pages, String foundIn, String stoppedBy, Instant createdAt,
            List<Page> audits) {}

    public Optional<Check> find(UUID id) {
        return db.sql("SELECT id, url, pages, found_in, stopped_by, created_at FROM checks WHERE id = :id")
                .param("id", id)
                .query((rs, row) -> new Check(rs.getObject("id", UUID.class), rs.getString("url"), rs.getInt("pages"),
                        rs.getString("found_in"), rs.getString("stopped_by"), instant(rs, "created_at"), List.of()))
                .optional()
                .map(check -> new Check(check.id(), check.url(), check.pages(), check.foundIn(), check.stoppedBy(),
                        check.createdAt(), pagesOf(id)));
    }

    private List<Page> pagesOf(UUID check) {
        return db.sql("""
                SELECT id, url, check_position, status, stage, created_at, finished_at, failure_code, failure_message,
                       (status = 'running' AND lease_until >= now()) AS being_scanned
                FROM audits WHERE check_id = :check ORDER BY check_position
                """)
                .param("check", check)
                .query((rs, row) -> new Page(rs.getObject("id", UUID.class), rs.getString("url"),
                        rs.getInt("check_position"), rs.getString("status"), rs.getString("stage"), rs.getBoolean("being_scanned"),
                        instant(rs, "created_at"), instant(rs, "finished_at"), rs.getString("failure_code"),
                        rs.getString("failure_message")))
                .list();
    }

    // ---- The worker's side ----------------------------------------------------------------

    /**
     * Where a check's other pages came from: its {@code found_in}. NONE: the site was read and
     * gave nothing to add. UNREAD: it was never read (no time was left after the first page, or
     * the read failed), so nothing is known about its other pages.
     */
    public enum FoundIn {
        SITEMAP("sitemap"), MENU("menu"), NONE("none"), UNREAD("unread");

        final String code;

        FoundIn(String code) {
            this.code = code;
        }
    }

    /**
     * The limits each page a worker adds is held to, as the API holds a submitted page
     * (api.RateLimiter): the month's worker time must not be used up, and it counts against the
     * site's for the day, everyone's for the day, and for the month.
     *
     * <p>The queue's cap ({@code probe.api.max-queued}) is not one of them, on purpose: it keeps
     * a flood of submissions from piling up, and a check adds at most 4 pages to its own
     * submission, each one already held to these.
     */
    public record Limits(int perSitePerDay, int everyonePerDay, int everyonePerMonth, long workerSecondsPerMonth) {}

    /**
     * Stores the first page's result ({@code store}, one of {@link AuditJobs}'s finishing
     * methods) and, in the same transaction, queues the check's other pages, in this order, each
     * counted against {@code limits}. The first page a limit refuses, and every one after it, is
     * not queued; the check records which limit it was. When the claim is no longer this
     * worker's, nothing is stored and nothing queued.
     *
     * @param pages the other pages, already checked by the URL guard, at most the check's number less one
     * @return whether the result was stored
     */
    public boolean finishFirstPage(AuditJobs.Claim claim, BooleanSupplier store, List<URI> pages,
            FoundIn foundIn, Limits limits) {
        if (claim.checkId() == null || claim.checkPosition() != 0) {
            throw new IllegalArgumentException("Audit " + claim.id() + " is not the first page of a check");
        }
        Boolean stored = transaction.execute(status -> {
            if (!store.getAsBoolean()) {
                return false;
            }
            String stoppedBy = null;
            int position = 0;
            for (URI page : pages) {
                stoppedBy = refusal(page, limits);
                if (stoppedBy != null) {
                    break;
                }
                position++;
                db.sql("""
                        INSERT INTO audits (id, url, status, check_id, check_position)
                        VALUES (:id, :url, 'queued', :check, :position)
                        """)
                        .param("id", UUID.randomUUID())
                        .param("url", page.toString())
                        .param("check", claim.checkId())
                        .param("position", position)
                        .update();
            }
            db.sql("UPDATE checks SET found_in = :foundIn, stopped_by = :stoppedBy WHERE id = :id")
                    .param("foundIn", foundIn.code)
                    .param("stoppedBy", stoppedBy)
                    .param("id", claim.checkId())
                    .update();
            return true;
        });
        return Boolean.TRUE.equals(stored);
    }

    /**
     * Counts one page against each limit in turn; which one refused it, or null. The month's
     * worker time is checked first and counts nothing, as in the API; it is "daily", as the
     * API's 429 calls it.
     */
    private String refusal(URI page, Limits limits) {
        if (this.limits.reachedThisMonth(RateLimits.MONTH_WORKER_SECONDS, limits.workerSecondsPerMonth()).isPresent()) {
            return "daily";
        }
        if (this.limits.take(RateLimits.siteKey(page), limits.perSitePerDay(), RateLimits.LONGEST_WINDOW).isPresent()) {
            return "site";
        }
        if (this.limits.take(RateLimits.EVERYONE, limits.everyonePerDay(), RateLimits.LONGEST_WINDOW).isPresent()
                || this.limits.takeThisMonth(RateLimits.MONTH_SCANS, limits.everyonePerMonth()).isPresent()) {
            return "daily";
        }
        return null;
    }

    /**
     * Retention: deletes checks older than {@code keep} that have no audit left, once
     * {@link AuditJobs#deleteFinishedBefore} has deleted their pages.
     */
    public int deleteEmptyBefore(Duration keep) {
        return db.sql("""
                DELETE FROM checks c
                WHERE c.created_at < now() - :keepMillis * interval '1 millisecond'
                  AND NOT EXISTS (SELECT 1 FROM audits a WHERE a.check_id = c.id)
                """)
                .param("keepMillis", keep.toMillis())
                .update();
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        OffsetDateTime time = rs.getObject(column, OffsetDateTime.class);
        return time == null ? null : time.toInstant();
    }
}
