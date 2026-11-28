package dev.probe.api;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.concurrent.ConcurrentHashMap;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.stereotype.Component;
import org.springframework.web.filter.OncePerRequestFilter;

/**
 * A ceiling on every request to the API instance, whatever its path (the health checks too), not
 * just new scans: each client ({@link ClientAddress}) may make
 * {@code probe.api.request-limit.per-minute} requests a minute, counted in whole clock minutes, and
 * at most {@code probe.api.request-limit.screenshots-per-minute} of them may be screenshots, the
 * biggest answers. More is answered 429 before any other work is done, so someone hammering the
 * API (bad requests, endless polling, the same image again and again) can't keep its instances
 * busy and run up the bill. {@link RateLimiter} still limits how many scans start and how many
 * screenshot bytes everyone together is sent; this limits each client.
 *
 * <p>A real visitor's page polls a scan at most once a second (web/src/lib/scan-poll.ts), and
 * fetches a report and its two screenshots once. Several visitors can share one address (a mobile
 * network, an office), so the defaults (600 requests, 30 screenshots) leave room for ten of them
 * at once.
 *
 * <p>Cloud Run's health checks reach the instance without an X-Forwarded-For, so they are counted
 * against the address they come from, which no visitor's request can claim (Cloud Run's front end
 * adds the visitor's own address to every request from outside), and they come far less often
 * than the limit.
 *
 * <p>The counts live in this instance's memory, not Postgres: a refusal must cost next to nothing.
 * With {@code --max-instances 3} a client could at most triple the limit, still a small fraction
 * of what the instances can serve.
 */
@Component
@Profile("api")
@Order(Ordered.HIGHEST_PRECEDENCE)
class RequestLimit extends OncePerRequestFilter {

    /** Clients counted at once before the old minutes' counts are cleared out. */
    static final int MAX_TRACKED = 50_000;

    private record Count(long minute, int requests) {}

    private final ClientAddress clients;
    private final int perMinute;
    private final int screenshotsPerMinute;
    private final Clock clock;
    private final ConcurrentHashMap<String, Count> counts = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<String, Count> screenshots = new ConcurrentHashMap<>();

    @Autowired
    RequestLimit(ClientAddress clients, @Value("${probe.api.request-limit.per-minute}") int perMinute,
            @Value("${probe.api.request-limit.screenshots-per-minute}") int screenshotsPerMinute) {
        this(clients, perMinute, screenshotsPerMinute, Clock.systemUTC());
    }

    RequestLimit(ClientAddress clients, int perMinute, int screenshotsPerMinute, Clock clock) {
        this.clients = clients;
        this.perMinute = perMinute;
        this.screenshotsPerMinute = screenshotsPerMinute;
        this.clock = clock;
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long now = clock.millis();
        long minute = now / 60_000;
        String client = clients.of(request);
        if (count(counts, client, minute) > perMinute) {
            refuse(response, now, minute, "Too many requests from this address.");
            return;
        }
        if (isScreenshot(request.getRequestURI()) && count(screenshots, client, minute) > screenshotsPerMinute) {
            refuse(response, now, minute, "Too many screenshots from this address.");
            return;
        }
        chain.doFilter(request, response);
    }

    /** /v1/audits/{id}/screenshot and /v1/audits/{id}/screenshot-320. */
    private static boolean isScreenshot(String path) {
        return path.startsWith("/v1/audits/") && (path.endsWith("/screenshot") || path.endsWith("/screenshot-320"));
    }

    /** Adds one to the client's count for this minute and returns it. */
    private static int count(ConcurrentHashMap<String, Count> counts, String client, long minute) {
        if (counts.size() > MAX_TRACKED) {
            counts.values().removeIf(count -> count.minute() < minute);
        }
        return counts.merge(client, new Count(minute, 1),
                (old, one) -> old.minute() == minute ? new Count(minute, old.requests() + 1) : one).requests();
    }

    private static void refuse(HttpServletResponse response, long now, long minute, String why) throws IOException {
        long seconds = Math.max(1, ((minute + 1) * 60_000 - now + 999) / 1000);
        response.setStatus(429);
        response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(seconds));
        response.setContentType(MediaType.APPLICATION_JSON_VALUE);
        response.setCharacterEncoding(StandardCharsets.UTF_8.name());
        response.getWriter().write("{\"error\":\"rate-limited\",\"message\":\"" + why
                + " Try again in " + ApiErrors.waitWords(seconds) + ".\",\"limit\":\"address\"}");
    }
}
