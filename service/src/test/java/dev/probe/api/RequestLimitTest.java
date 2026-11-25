package dev.probe.api;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockFilterChain;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpServletResponse;

/** The ceiling on every API request from one client ({@link RequestLimit}), on a clock we set. */
class RequestLimitTest {

    /** 20 seconds into a minute: the next minute starts in 40 seconds. */
    private static final Instant AT = Instant.parse("2026-11-25T12:00:20Z");

    private final MutableClock clock = new MutableClock(AT);
    private final RequestLimit limit = new RequestLimit(new ClientAddress(0), 3, clock);

    @Test
    void aClientMayMakeTheLimitInAMinuteThenIsAnswered429WithWhenToTryAgain() throws Exception {
        AtomicInteger reached = new AtomicInteger();
        for (int i = 0; i < 3; i++) {
            assertThat(send("/v1/audits/abc", "203.0.113.5", reached).getStatus()).isEqualTo(200);
        }

        MockHttpServletResponse refused = send("/v1/audits/abc", "203.0.113.5", reached);

        assertThat(refused.getStatus()).isEqualTo(429);
        assertThat(refused.getHeader("Retry-After")).isEqualTo("40");
        assertThat(refused.getContentAsString())
                .isEqualTo("{\"error\":\"rate-limited\",\"message\":\"Too many requests from this address."
                        + " Try again in 40 seconds.\",\"limit\":\"address\"}");
        // The refused request never reached the controller.
        assertThat(reached).hasValue(3);
    }

    @Test
    void eachClientHasItsOwnCount() throws Exception {
        AtomicInteger reached = new AtomicInteger();
        for (int i = 0; i < 3; i++) {
            send("/v1/audits", "203.0.113.5", reached);
        }

        assertThat(send("/v1/audits", "198.51.100.7", reached).getStatus()).isEqualTo(200);
        assertThat(send("/v1/audits", "203.0.113.5", reached).getStatus()).isEqualTo(429);
    }

    @Test
    void theCountStartsAgainEachMinute() throws Exception {
        AtomicInteger reached = new AtomicInteger();
        for (int i = 0; i < 4; i++) {
            send("/v1/audits", "203.0.113.5", reached);
        }

        clock.now = AT.plusSeconds(40);

        assertThat(send("/v1/audits", "203.0.113.5", reached).getStatus()).isEqualTo(200);
    }

    @Test
    void onlyTheApiIsCountedNotHealthChecks() throws Exception {
        AtomicInteger reached = new AtomicInteger();
        for (int i = 0; i < 10; i++) {
            assertThat(send("/actuator/health", "203.0.113.5", reached).getStatus()).isEqualTo(200);
        }
        assertThat(send("/v1/audits", "203.0.113.5", reached).getStatus()).isEqualTo(200);
    }

    private MockHttpServletResponse send(String path, String address, AtomicInteger reached) throws Exception {
        MockHttpServletRequest request = new MockHttpServletRequest("GET", path);
        request.setRemoteAddr(address);
        MockHttpServletResponse response = new MockHttpServletResponse();
        limit.doFilter(request, response, new MockFilterChain(new jakarta.servlet.http.HttpServlet() {
            @Override
            protected void service(jakarta.servlet.http.HttpServletRequest req, jakarta.servlet.http.HttpServletResponse res) {
                reached.incrementAndGet();
                res.setStatus(200);
            }
        }));
        return response;
    }

    /** A clock that stays where it is put. */
    private static final class MutableClock extends Clock {
        Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }

        @Override
        public Instant instant() {
            return now;
        }
    }
}
