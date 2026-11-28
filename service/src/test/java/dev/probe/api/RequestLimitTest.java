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
    private RequestLimit limit = new RequestLimit(new ClientAddress(0), 3, 3, clock);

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

    /**
     * Every path is counted, the health checks too, so hammering any of them is refused as
     * cheaply. Cloud Run's own health checks still get through: they reach the instance without
     * an X-Forwarded-For, so they are counted against their own address, which no visitor's
     * request can claim, and they come far less often than the limit.
     */
    @Test
    void everyPathIsCountedHealthChecksToo() throws Exception {
        AtomicInteger reached = new AtomicInteger();
        assertThat(send("/readyz", "203.0.113.5", reached).getStatus()).isEqualTo(200);
        assertThat(send("/livez", "203.0.113.5", reached).getStatus()).isEqualTo(200);
        assertThat(send("/actuator/health", "203.0.113.5", reached).getStatus()).isEqualTo(200);

        assertThat(send("/readyz", "203.0.113.5", reached).getStatus()).isEqualTo(429);
        assertThat(send("/anything-else", "203.0.113.5", reached).getStatus()).isEqualTo(429);
        assertThat(send("/readyz", "198.51.100.7", reached).getStatus()).as("another address").isEqualTo(200);
    }

    /**
     * Screenshots are the API's biggest answers, so each client also has a stricter limit on
     * them (2 a minute here, with 10 requests of any kind). Other requests are still allowed up
     * to their own limit.
     */
    @Test
    void screenshotsHaveTheirOwnStricterLimit() throws Exception {
        limit = new RequestLimit(new ClientAddress(0), 10, 2, clock);
        AtomicInteger reached = new AtomicInteger();
        assertThat(send("/v1/audits/abc/screenshot", "203.0.113.5", reached).getStatus()).isEqualTo(200);
        assertThat(send("/v1/audits/abc/screenshot-320", "203.0.113.5", reached).getStatus()).isEqualTo(200);

        MockHttpServletResponse refused = send("/v1/audits/def/screenshot", "203.0.113.5", reached);

        assertThat(refused.getStatus()).isEqualTo(429);
        assertThat(refused.getHeader("Retry-After")).isEqualTo("40");
        assertThat(refused.getContentAsString())
                .isEqualTo("{\"error\":\"rate-limited\",\"message\":\"Too many screenshots from this address."
                        + " Try again in 40 seconds.\",\"limit\":\"address\"}");
        assertThat(send("/v1/audits/abc", "203.0.113.5", reached).getStatus()).as("not a screenshot").isEqualTo(200);
        assertThat(send("/v1/audits/abc/screenshot", "198.51.100.7", reached).getStatus()).as("another address").isEqualTo(200);
        assertThat(reached).hasValue(4);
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
