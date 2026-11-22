package dev.probe.api;

import dev.probe.jobs.RateLimits;
import java.time.Duration;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Decides whether a client may submit another scan. HANDOFF §9: "Rate limit per IP and cap
 * concurrent browsers."
 *
 * <p>Each client ({@link ClientAddress}) may make {@code probe.api.rate-limit.max} counted
 * submissions per {@code probe.api.rate-limit.window}. The count is kept in Postgres
 * ({@link RateLimits}), so it holds however many API instances are running. The controller
 * decides what is counted: a cached answer is not (it costs nothing), every submission that
 * needs a DNS lookup is, whether or not the URL is then refused.
 */
@Component
@Profile("api")
class RateLimiter {

    private final RateLimits limits;
    private final int max;
    private final Duration window;

    RateLimiter(RateLimits limits, @Value("${probe.api.rate-limit.max}") int max,
            @Value("${probe.api.rate-limit.window}") Duration window) {
        this.limits = limits;
        this.max = max;
        this.window = window;
    }

    /** Counts one submission from this client. Empty to allow it, otherwise how long to wait. */
    Optional<Duration> take(String client) {
        return limits.take(client, max, window);
    }
}
