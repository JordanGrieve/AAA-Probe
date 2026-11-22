package dev.probe.jobs;

import java.time.Duration;
import java.util.Optional;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The SQL behind the API's per-client rate limit: a fixed-window counter in the
 * {@code rate_limits} table, shared by every API instance.
 *
 * <p>Fixed window: time is cut into windows of equal length (10:00 to 10:10, 10:10 to 10:20 and
 * so on) and each client may make {@code limit} counted requests in each. Simple and exact, at
 * the price that a client can make up to twice the limit in a short time across a boundary (the
 * end of one window and the start of the next). For a limit of a few scans per ten minutes that
 * is acceptable.
 */
@Repository
@Profile("api")
public class RateLimits {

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
                VALUES (:client, to_timestamp(floor(extract(epoch FROM now()) / :seconds) * :seconds), 1)
                ON CONFLICT (client, window_start) DO UPDATE SET count = r.count + 1
                RETURNING r.count,
                          extract(epoch FROM r.window_start + :seconds * interval '1 second' - now()) AS remaining
                """)
                .param("client", client)
                .param("seconds", seconds)
                .query((rs, row) -> new Counted(rs.getInt("count"), rs.getDouble("remaining")))
                .single();
        if (counted.count() == 1) {
            // The client's first request in this window: a good moment to forget old windows.
            // It runs at most once per client per window, so it costs little.
            db.sql("DELETE FROM rate_limits WHERE window_start < now() - :seconds * interval '1 second'")
                    .param("seconds", 2 * seconds)
                    .update();
        }
        if (counted.count() <= limit) {
            return Optional.empty();
        }
        return Optional.of(Duration.ofSeconds((long) Math.ceil(Math.max(1, counted.remaining()))));
    }

    private record Counted(int count, double remaining) {}
}
