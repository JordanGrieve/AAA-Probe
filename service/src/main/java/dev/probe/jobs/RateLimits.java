package dev.probe.jobs;

import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The SQL behind the API's limits: counters in the {@code rate_limits} table, shared by every API
 * instance. The "client" is any key: a visitor's address, a network, a site, or one key for
 * everyone (api.RateLimiter), each with its own window. The worker counts a check's other pages
 * against the site's and everyone's keys as it queues them ({@link Checks}).
 *
 * <p>Fixed window: time is cut into windows of equal length (10:00 to 11:00, 11:00 to 12:00 and
 * so on; a day's window runs from midnight to midnight UTC) and each key may make {@code limit}
 * counted requests in each. Simple and exact, at
 * the price that a client can make up to twice the limit in a short time across a boundary (the
 * end of one window and the start of the next). For a limit of a few scans per ten minutes that
 * is acceptable.
 *
 * <p>Calendar months (UTC) are not of equal length, so their counts have their own methods
 * ({@link #takeThisMonth}, {@link #reachedThisMonth}) and keys starting {@link #MONTHLY}. The
 * worker adds its time to {@link #MONTH_WORKER_SECONDS} itself, as each attempt ends
 * ({@link AuditJobs}).
 */
@Repository
@Profile({"api", "worker"})
public class RateLimits {

    /**
     * The longest fixed window any limit uses (the daily ones), which the clean-up keeps clear
     * of. Calendar-month counts are kept until their month is over.
     */
    public static final Duration LONGEST_WINDOW = Duration.ofDays(1);

    /** Every calendar-month count's key starts with this, so the clean-up knows to keep it for the month. */
    public static final String MONTHLY = "month:";
    /** Scans started this month by everyone together (api.RateLimiter). */
    public static final String MONTH_SCANS = MONTHLY + "scans";
    /** Scans started today by everyone together (api.RateLimiter, and Checks for a check's other pages). */
    public static final String EVERYONE = "everyone";

    /** The key that counts a site's scans for the day: {@code site:} and {@link #site}. */
    public static String siteKey(URI url) {
        return "site:" + site(url);
    }

    /**
     * The site a URL belongs to, as the per-site limit counts it: its host in lower case, without
     * a final dot or a leading "www.", so example.com, WWW.Example.com. and www.example.com are
     * one site. Other subdomains are sites of their own.
     */
    public static String site(URI url) {
        String host = url.getHost().toLowerCase(Locale.ROOT);
        if (host.endsWith(".")) {
            host = host.substring(0, host.length() - 1);
        }
        return host.startsWith("www.") ? host.substring(4) : host;
    }
    /** Seconds of scanning this month, across every worker: each attempt adds its time when it ends (AuditJobs). */
    public static final String MONTH_WORKER_SECONDS = MONTHLY + "worker-seconds";

    /** The start of this calendar month in UTC, as SQL: the window of every monthly count. */
    static final String MONTH_START = "(date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC')";

    /** The start of this fixed window of {@code :seconds} seconds, as SQL. */
    private static final String WINDOW_START = "to_timestamp(floor(extract(epoch FROM now()) / :seconds) * :seconds)";

    private final JdbcClient db;

    public RateLimits(JdbcClient db) {
        this.db = db;
    }

    /**
     * Counts one request from {@code client} and says whether it is over the limit.
     *
     * <p>One statement does the count: {@code INSERT ... ON CONFLICT DO UPDATE} either creates
     * the client's row for this window or adds one to it, and Postgres makes concurrent ones
     * wait for each other on that row, so two API instances can never both see the same count.
     *
     * @return empty if the request is within the limit, otherwise how long until the window ends
     */
    public Optional<Duration> take(String client, int limit, Duration window) {
        long seconds = Math.max(1, window.toSeconds());
        Counted counted = db.sql("""
                INSERT INTO rate_limits AS r (client, window_start, count)
                VALUES (:client, %s, 1)
                ON CONFLICT (client, window_start) DO UPDATE SET count = r.count + 1
                RETURNING r.count,
                          extract(epoch FROM r.window_start + :seconds * interval '1 second' - now()) AS remaining
                """.formatted(WINDOW_START))
                .param("client", client)
                .param("seconds", seconds)
                .query((rs, row) -> new Counted(rs.getLong("count"), rs.getDouble("remaining")))
                .single();
        if (counted.count() == 1) {
            // The client's first request in this window: a good moment to forget old windows.
            // It runs at most once per client per window, so it costs little. The table holds
            // limits with different windows (an hour, a day), so only rows older than twice the
            // longest window go: a short window's clean-up must not delete a day's count. A
            // month's count goes once its month is over, not before.
            db.sql("""
                    DELETE FROM rate_limits
                    WHERE window_start < now() - :seconds * interval '1 second'
                      AND (left(client, :prefixLength) <> :monthly OR window_start < %s)
                    """.formatted(MONTH_START))
                    .param("seconds", 2 * Math.max(seconds, LONGEST_WINDOW.toSeconds()))
                    .param("prefixLength", MONTHLY.length())
                    .param("monthly", MONTHLY)
                    .update();
        }
        return over(counted, limit);
    }

    /**
     * Adds {@code amount} to {@code counter}'s total for this fixed window, unless the total has
     * already reached {@code limit}: for budgets of something other than requests, such as bytes
     * sent. The conditional update makes concurrent callers take turns on the row, so at most one
     * amount goes over the limit.
     *
     * @return empty if the amount was added, otherwise how long until the window ends
     */
    public Optional<Duration> spend(String counter, long amount, long limit, Duration window) {
        long seconds = Math.max(1, window.toSeconds());
        Optional<Long> added = db.sql("""
                INSERT INTO rate_limits AS r (client, window_start, count)
                VALUES (:client, %s, :amount)
                ON CONFLICT (client, window_start) DO UPDATE SET count = r.count + :amount
                WHERE r.count < :limit
                RETURNING r.count
                """.formatted(WINDOW_START))
                .param("client", counter)
                .param("seconds", seconds)
                .param("amount", amount)
                .param("limit", limit)
                .query(Long.class)
                .optional();
        if (added.isPresent()) {
            return Optional.empty();
        }
        double remaining = db.sql("SELECT extract(epoch FROM %s + :seconds * interval '1 second' - now())".formatted(WINDOW_START))
                .param("seconds", seconds)
                .query(Double.class)
                .single();
        return Optional.of(wait(remaining));
    }

    /**
     * Counts one against this calendar month's {@code counter} (a {@link #MONTHLY} key), like
     * {@link #take} does for a fixed window.
     *
     * @return empty if within the limit, otherwise how long until the month ends
     */
    public Optional<Duration> takeThisMonth(String counter, long limit) {
        Counted counted = db.sql("""
                INSERT INTO rate_limits AS r (client, window_start, count)
                VALUES (:client, %1$s, 1)
                ON CONFLICT (client, window_start) DO UPDATE SET count = r.count + 1
                RETURNING r.count, extract(epoch FROM %1$s + interval '1 month' - now()) AS remaining
                """.formatted(MONTH_START))
                .param("client", monthly(counter))
                .query((rs, row) -> new Counted(rs.getLong("count"), rs.getDouble("remaining")))
                .single();
        return over(counted, limit);
    }

    /**
     * Whether this calendar month's {@code counter} (a {@link #MONTHLY} key) has reached
     * {@code limit}, without adding to it.
     *
     * @return empty if not, otherwise how long until the month ends
     */
    public Optional<Duration> reachedThisMonth(String counter, long limit) {
        Counted counted = db.sql("""
                SELECT coalesce((SELECT count FROM rate_limits WHERE client = :client AND window_start = %1$s), 0) AS count,
                       extract(epoch FROM %1$s + interval '1 month' - now()) AS remaining
                """.formatted(MONTH_START))
                .param("client", monthly(counter))
                .query((rs, row) -> new Counted(rs.getLong("count"), rs.getDouble("remaining")))
                .single();
        return counted.count() < limit ? Optional.empty() : Optional.of(wait(counted.remaining()));
    }

    private static String monthly(String counter) {
        if (!counter.startsWith(MONTHLY)) {
            throw new IllegalArgumentException("A monthly count's key must start with " + MONTHLY + ": " + counter);
        }
        return counter;
    }

    private static Optional<Duration> over(Counted counted, long limit) {
        return counted.count() <= limit ? Optional.empty() : Optional.of(wait(counted.remaining()));
    }

    private static Duration wait(double remaining) {
        return Duration.ofSeconds((long) Math.ceil(Math.max(1, remaining)));
    }

    private record Counted(long count, double remaining) {}
}
