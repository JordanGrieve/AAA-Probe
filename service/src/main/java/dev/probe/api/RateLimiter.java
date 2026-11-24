package dev.probe.api;

import dev.probe.jobs.RateLimits;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Decides whether another scan may start. HANDOFF §9: "Rate limit per IP and cap concurrent
 * browsers." Four limits, each a count in Postgres ({@link RateLimits}), so they hold however many
 * API instances are running:
 * <ul>
 *   <li><b>address</b>: each client ({@link ClientAddress}) may start {@code probe.api.rate-limit.max}
 *       scans per {@code probe.api.rate-limit.window}, and {@code probe.api.rate-limit.daily-max}
 *       per day;</li>
 *   <li><b>site</b>: each site may be scanned {@code probe.api.site-limit.daily-max} times a day,
 *       by everyone together, so Probe can't be used to hammer one site and changing the path or
 *       query to dodge the cache doesn't help;</li>
 *   <li><b>daily</b>: all visitors together may start {@code probe.api.daily-limit} scans a day,
 *       a hard ceiling on what the scanner costs.</li>
 * </ul>
 * A day runs from midnight to midnight UTC. The controller decides what is counted and in which
 * order (AuditController.submit).
 */
@Component
@Profile("api")
class RateLimiter {

    /** Which limit refused a scan: the {@code limit} field of the 429's body. */
    enum Limit {
        ADDRESS("address"), SITE("site"), DAILY("daily"), BUSY("busy");

        final String code;

        Limit(String code) {
            this.code = code;
        }
    }

    /** A refusal: which limit, and how long until it lets scans through again. */
    record Refusal(Limit limit, Duration retryAfter) {}

    static final Duration DAY = RateLimits.LONGEST_WINDOW;

    private final RateLimits limits;
    private final int perWindow;
    private final Duration window;
    private final int perDay;
    private final int perSitePerDay;
    private final int everyonePerDay;

    RateLimiter(RateLimits limits,
            @Value("${probe.api.rate-limit.max}") int perWindow,
            @Value("${probe.api.rate-limit.window}") Duration window,
            @Value("${probe.api.rate-limit.daily-max}") int perDay,
            @Value("${probe.api.site-limit.daily-max}") int perSitePerDay,
            @Value("${probe.api.daily-limit}") int everyonePerDay) {
        if (window.compareTo(DAY) > 0) {
            throw new IllegalArgumentException("probe.api.rate-limit.window must be a day or less");
        }
        this.limits = limits;
        this.perWindow = perWindow;
        this.window = window;
        this.perDay = perDay;
        this.perSitePerDay = perSitePerDay;
        this.everyonePerDay = everyonePerDay;
    }

    /**
     * Counts one scan from this client, against its short window and then its day. A client
     * already over its short window isn't counted against its day too.
     */
    Optional<Refusal> forClient(String client) {
        Optional<Duration> wait = limits.take("client:" + client, perWindow, window);
        if (wait.isEmpty()) {
            wait = limits.take("client-day:" + client, perDay, DAY);
        }
        return wait.map(w -> new Refusal(Limit.ADDRESS, w));
    }

    /** Counts one scan of this site (see {@link #site}). */
    Optional<Refusal> forSite(URI url) {
        return limits.take("site:" + site(url), perSitePerDay, DAY).map(w -> new Refusal(Limit.SITE, w));
    }

    /** Counts one scan against everyone's daily total. */
    Optional<Refusal> forEveryone() {
        return limits.take("everyone", everyonePerDay, DAY).map(w -> new Refusal(Limit.DAILY, w));
    }

    /**
     * The site a URL belongs to, as the per-site limit counts it: its host in lower case, without
     * a final dot or a leading "www.", so example.com, WWW.Example.com. and www.example.com are
     * one site. Other subdomains are sites of their own.
     */
    static String site(URI url) {
        String host = url.getHost().toLowerCase(Locale.ROOT);
        if (host.endsWith(".")) {
            host = host.substring(0, host.length() - 1);
        }
        return host.startsWith("www.") ? host.substring(4) : host;
    }
}
