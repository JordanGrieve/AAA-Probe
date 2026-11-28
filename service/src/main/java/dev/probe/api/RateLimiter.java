package dev.probe.api;

import dev.probe.jobs.RateLimits;
import java.net.URI;
import java.time.Duration;
import java.util.Locale;
import java.util.Optional;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import org.springframework.util.unit.DataSize;

/**
 * Decides whether another scan may start, and whether another screenshot may be sent. HANDOFF §9:
 * "Rate limit per IP and cap concurrent browsers." Each limit is a count in Postgres
 * ({@link RateLimits}), so they hold however many API instances are running:
 * <ul>
 *   <li><b>address</b>: each client ({@link ClientAddress}) may start {@code probe.api.rate-limit.max}
 *       scans per {@code probe.api.rate-limit.window}, and {@code probe.api.rate-limit.daily-max}
 *       per day;</li>
 *   <li><b>network</b>: each IPv4 /24 and each IPv6 /48 ({@link ClientAddress#network}) may start
 *       {@code probe.api.network-limit.max} scans per {@code probe.api.network-limit.window},
 *       so someone holding a block of addresses can't multiply their scans by it;</li>
 *   <li><b>site</b>: each site may be scanned {@code probe.api.site-limit.daily-max} times a day,
 *       by everyone together, so Probe can't be used to hammer one site and changing the path or
 *       query to dodge the cache doesn't help;</li>
 *   <li><b>daily</b>: all visitors together may start {@code probe.api.daily-limit} scans a day,
 *       a hard ceiling on what the scanner costs;</li>
 *   <li><b>monthly</b>: and {@code probe.api.monthly-limit} scans a calendar month, and none at
 *       all once the workers have spent {@code probe.api.monthly-worker-time} scanning this month
 *       (each attempt adds its time when it ends: jobs.AuditJobs);</li>
 *   <li><b>screenshot bytes</b>: everyone's screenshot downloads together may add up to
 *       {@code probe.api.screenshot-bytes.hourly-max} an hour, a ceiling on what serving them costs.</li>
 * </ul>
 * A day runs from midnight to midnight UTC, a month from the 1st to the 1st. The controller
 * decides what is counted and in which order (AuditController.submit).
 */
@Component
@Profile("api")
class RateLimiter {

    /**
     * Which limit refused: the {@code limit} field of the 429's body. The month's limits answer
     * "daily": the viewer already explains that code (everyone's scans are used up, try later),
     * and the message and Retry-After say it is the month.
     */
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
    static final Duration HOUR = Duration.ofHours(1);

    /** The screenshot budget is counted in KiB, so an hour's total never nears the column's limit. */
    private static final String SCREENSHOT_KIB = "screenshot-kib";

    private final RateLimits limits;
    private final int perWindow;
    private final Duration window;
    private final int perDay;
    private final int perNetwork;
    private final Duration networkWindow;
    private final int perSitePerDay;
    private final int everyonePerDay;
    private final int everyonePerMonth;
    private final long workerSecondsPerMonth;
    private final long screenshotKibPerHour;

    RateLimiter(RateLimits limits,
            @Value("${probe.api.rate-limit.max}") int perWindow,
            @Value("${probe.api.rate-limit.window}") Duration window,
            @Value("${probe.api.rate-limit.daily-max}") int perDay,
            @Value("${probe.api.network-limit.max}") int perNetwork,
            @Value("${probe.api.network-limit.window}") Duration networkWindow,
            @Value("${probe.api.site-limit.daily-max}") int perSitePerDay,
            @Value("${probe.api.daily-limit}") int everyonePerDay,
            @Value("${probe.api.monthly-limit}") int everyonePerMonth,
            @Value("${probe.api.monthly-worker-time}") Duration workerTimePerMonth,
            @Value("${probe.api.screenshot-bytes.hourly-max}") DataSize screenshotBytesPerHour) {
        if (window.compareTo(DAY) > 0 || networkWindow.compareTo(DAY) > 0) {
            throw new IllegalArgumentException("probe.api.rate-limit.window and probe.api.network-limit.window must be a day or less");
        }
        this.limits = limits;
        this.perWindow = perWindow;
        this.window = window;
        this.perDay = perDay;
        this.perNetwork = perNetwork;
        this.networkWindow = networkWindow;
        this.perSitePerDay = perSitePerDay;
        this.everyonePerDay = everyonePerDay;
        this.everyonePerMonth = everyonePerMonth;
        this.workerSecondsPerMonth = workerTimePerMonth.toSeconds();
        this.screenshotKibPerHour = Math.max(1, screenshotBytesPerHour.toKilobytes());
    }

    /**
     * Counts one scan from this client ({@link ClientAddress#of}), against its short window and
     * then its day. A client already over its short window isn't counted against its day too.
     */
    Optional<Refusal> forClient(String client) {
        Optional<Duration> wait = limits.take("client:" + client, perWindow, window);
        if (wait.isEmpty()) {
            wait = limits.take("client-day:" + client, perDay, DAY);
        }
        return wait.map(w -> new Refusal(Limit.ADDRESS, w));
    }

    /**
     * Counts one scan from this network ({@link ClientAddress#networkOf}). The viewer explains it
     * as the address's limit: to the visitor it is the same thing.
     */
    Optional<Refusal> forNetwork(String network) {
        return limits.take("network:" + network, perNetwork, networkWindow).map(w -> new Refusal(Limit.ADDRESS, w));
    }

    /** Counts one scan of this site (see {@link #site}). */
    Optional<Refusal> forSite(URI url) {
        return limits.take("site:" + site(url), perSitePerDay, DAY).map(w -> new Refusal(Limit.SITE, w));
    }

    /** Counts one scan against everyone's daily total. */
    Optional<Refusal> forEveryone() {
        return limits.take("everyone", everyonePerDay, DAY).map(w -> new Refusal(Limit.DAILY, w));
    }

    /** Counts one scan against everyone's total for this calendar month. */
    Optional<Refusal> forTheMonth() {
        return limits.takeThisMonth(RateLimits.MONTH_SCANS, everyonePerMonth).map(w -> new Refusal(Limit.DAILY, w));
    }

    /** Whether the workers have used up this month's time. Counts nothing. */
    Optional<Refusal> workerTimeLeft() {
        return limits.reachedThisMonth(RateLimits.MONTH_WORKER_SECONDS, workerSecondsPerMonth)
                .map(w -> new Refusal(Limit.DAILY, w));
    }

    /** Counts a screenshot of this many bytes against the hour's budget, unless it is used up. */
    Optional<Refusal> forScreenshot(long bytes) {
        long kib = Math.max(1, (bytes + 1023) / 1024);
        return limits.spend(SCREENSHOT_KIB, kib, screenshotKibPerHour, HOUR).map(w -> new Refusal(Limit.BUSY, w));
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
