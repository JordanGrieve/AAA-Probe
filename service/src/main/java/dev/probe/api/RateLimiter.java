package dev.probe.api;

import java.time.Duration;
import java.util.Optional;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Decides whether a client may submit another scan. HANDOFF §9: "Rate limit per IP and cap
 * concurrent browsers."
 *
 * <p><b>S1 is a stub: it allows everything.</b> S2 replaces {@link Unlimited} with a real
 * per-IP limit; the controller and the 429 answer (with Retry-After) are already wired to
 * this interface. Note for S2: behind Cloud Run's proxy the client's address comes from
 * X-Forwarded-For, which must be read with care, not trusted blindly.
 */
interface RateLimiter {

    /** Empty to allow the request, otherwise how long the client should wait. */
    Optional<Duration> retryAfter(String clientAddress);

    /** The S1 stub. */
    @Component
    @Profile("api")
    class Unlimited implements RateLimiter {
        @Override
        public Optional<Duration> retryAfter(String clientAddress) {
            return Optional.empty();
        }
    }
}
