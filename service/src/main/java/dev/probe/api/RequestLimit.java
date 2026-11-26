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
 * A ceiling on every request to the API ({@code /v1/**}), not just new scans: each client
 * ({@link ClientAddress}) may make {@code probe.api.request-limit.per-minute} requests a minute,
 * counted in whole clock minutes. More is answered 429 before any other work is done, so someone
 * hammering the API (bad requests, endless polling) can't keep its instances busy and run up the
 * bill. {@link RateLimiter} still limits how many scans start; this limits everything else.
 *
 * <p>A real visitor's page polls a scan at most once a second (web/src/lib/scan-poll.ts), and
 * fetches a report and its screenshot once. Several visitors can share one address (a mobile
 * network, an office), so the default of 600 leaves room for ten of them at once.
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
    private final Clock clock;
    private final ConcurrentHashMap<String, Count> counts = new ConcurrentHashMap<>();

    @Autowired
    RequestLimit(ClientAddress clients, @Value("${probe.api.request-limit.per-minute}") int perMinute) {
        this(clients, perMinute, Clock.systemUTC());
    }

    RequestLimit(ClientAddress clients, int perMinute, Clock clock) {
        this.clients = clients;
        this.perMinute = perMinute;
        this.clock = clock;
    }

    @Override
    protected boolean shouldNotFilter(HttpServletRequest request) {
        return !request.getRequestURI().startsWith("/v1/");
    }

    @Override
    protected void doFilterInternal(HttpServletRequest request, HttpServletResponse response, FilterChain chain)
            throws ServletException, IOException {
        long now = clock.millis();
        long minute = now / 60_000;
        if (counts.size() > MAX_TRACKED) {
            counts.values().removeIf(count -> count.minute() < minute);
        }
        Count count = counts.merge(clients.of(request), new Count(minute, 1),
                (old, one) -> old.minute() == minute ? new Count(minute, old.requests() + 1) : one);
        if (count.requests() > perMinute) {
            long seconds = Math.max(1, ((minute + 1) * 60_000 - now + 999) / 1000);
            response.setStatus(429);
            response.setHeader(HttpHeaders.RETRY_AFTER, Long.toString(seconds));
            response.setContentType(MediaType.APPLICATION_JSON_VALUE);
            response.setCharacterEncoding(StandardCharsets.UTF_8.name());
            response.getWriter().write("{\"error\":\"rate-limited\",\"message\":\"Too many requests from this address."
                    + " Try again in " + ApiErrors.waitWords(seconds) + ".\",\"limit\":\"address\"}");
            return;
        }
        chain.doFilter(request, response);
    }
}
