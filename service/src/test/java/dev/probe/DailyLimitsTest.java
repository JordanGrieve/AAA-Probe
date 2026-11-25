package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.RateLimits;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The daily limits on POST /v1/audits, over real HTTP: each address 4 a day, each site 2 a day,
 * everyone together 5 a day (the short per-address window is set out of the way). Profile api
 * only, so nothing is scanned. Sites are made-up names under .test, which this test's guard lets
 * through without a lookup, so each test can use as many sites as it needs.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "probe.api.rate-limit.max=100", "probe.api.rate-limit.window=1h", "probe.api.rate-limit.daily-max=4",
    "probe.api.site-limit.daily-max=2", "probe.api.daily-limit=5", "probe.api.trusted-proxy-hops=1",
    "probe.api.max-queued=100"})
@ActiveProfiles("api")
@Import(DailyLimitsTest.MadeUpSites.class)
class DailyLimitsTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    private static final long DAY = Duration.ofDays(1).toSeconds();

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    /** Lets https://*.test/ through without DNS; everything else gets the real rules. */
    @TestConfiguration
    static class MadeUpSites {

        @Bean
        @Primary
        UrlGuard madeUpSitesGuard() {
            return new UrlGuard() {
                @Override
                public URI check(String raw) {
                    return madeUp(raw) ? UrlGuard.normalise(URI.create(raw)) : super.check(raw);
                }

                @Override
                public URI normalForm(String raw) {
                    return madeUp(raw) ? UrlGuard.normalise(URI.create(raw)) : super.normalForm(raw);
                }

                private static boolean madeUp(String raw) {
                    return raw != null && raw.matches("https://[A-Za-z0-9.-]+\\.test/.*");
                }
            };
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    JdbcClient db;

    @Autowired
    AuditJobs jobs;

    @Autowired
    RateLimits rateLimits;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void startClean() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM rate_limits").update();
    }

    /** Paths, case and "www." don't make another site; another subdomain or host does. */
    @Test
    void aSiteIsScannedAtMostTwiceADayByEveryoneTogether() throws Exception {
        assertThat(submit("203.0.113.20", "https://site-a.test/one").statusCode()).isEqualTo(202);
        assertThat(submit("203.0.113.21", "https://www.site-a.test/two").statusCode()).isEqualTo(202);

        HttpResponse<String> refused = submit("203.0.113.22", "https://SITE-A.test/three?x=1");

        assertRefused(refused, "site", "WCAG Checker has scanned this site as many times as it allows in a day. Try again in ");
        assertThat(submit("203.0.113.22", "https://site-b.test/").statusCode()).isEqualTo(202);
        assertThat(submit("203.0.113.22", "https://blog.site-a.test/").statusCode()).isEqualTo(202);
        assertThat(jobs.queued()).isEqualTo(4);
    }

    @Test
    void everyoneTogetherStartsAtMostFiveScansADay() throws Exception {
        for (int i = 0; i < 5; i++) {
            assertThat(submit("203.0.113." + (30 + i), "https://everyone-" + i + ".test/").statusCode()).isEqualTo(202);
        }

        HttpResponse<String> refused = submit("203.0.113.40", "https://everyone-5.test/");

        assertRefused(refused, "daily", "WCAG Checker has run as many scans as it can today. Try again in ");
        assertThat(jobs.queued()).isEqualTo(5);
    }

    @Test
    void eachAddressStartsAtMostFourScansADay() throws Exception {
        for (int i = 0; i < 4; i++) {
            assertThat(submit("203.0.113.50", "https://address-" + i + ".test/").statusCode()).isEqualTo(202);
        }

        assertRefused(submit("203.0.113.50", "https://address-4.test/"), "address", "Too many scans from your address. Try again in ");
        assertThat(submit("203.0.113.51", "https://address-4.test/").statusCode()).as("another address").isEqualTo(202);
    }

    /**
     * An address refused after its lookup is counted against the visitor (the lookup was made
     * for them) but not against the site's or everyone's day: it scanned nothing.
     */
    @Test
    void refusedAddressesDoNotUseUpTheDay() throws Exception {
        for (int i = 0; i < 3; i++) {
            assertThat(submit("203.0.113." + (60 + i), "https://no-such-site-" + i + ".invalid/").statusCode()).isEqualTo(400);
        }

        for (int i = 0; i < 5; i++) {
            assertThat(submit("203.0.113." + (70 + i), "https://after-" + i + ".test/").statusCode()).isEqualTo(202);
        }
    }

    /** A cached answer starts nothing, so it isn't counted against the site or the day. */
    @Test
    void cachedAnswersDoNotUseUpTheDay() throws Exception {
        assertThat(submit("203.0.113.80", "https://cached.test/").statusCode()).isEqualTo(202);
        for (int i = 0; i < 5; i++) {
            assertThat(submit("203.0.113." + (81 + i), "https://cached.test/").statusCode()).as("cached").isEqualTo(200);
        }

        assertThat(submit("203.0.113.90", "https://www.cached.test/other").statusCode()).as("the site's second").isEqualTo(202);
    }

    /**
     * The table holds hour and day windows together. A short window's clean-up must not delete
     * today's or yesterday's daily counts, only ones long past.
     */
    @Test
    void aShortWindowsCleanUpKeepsTheDailyCounts() {
        db.sql("INSERT INTO rate_limits (client, window_start, count) VALUES ('yesterday', now() - interval '25 hours', 9)").update();
        db.sql("INSERT INTO rate_limits (client, window_start, count) VALUES ('long-ago', now() - interval '3 days', 9)").update();

        assertThat(rateLimits.take("someone-new", 3, Duration.ofMinutes(1))).isEmpty();

        assertThat(db.sql("SELECT client FROM rate_limits ORDER BY client").query(String.class).list())
                .containsExactly("someone-new", "yesterday");
    }

    private static void assertRefused(HttpResponse<String> refused, String limit, String messageStart) {
        assertThat(refused.statusCode()).isEqualTo(429);
        JsonNode body = JSON.readTree(refused.body());
        assertThat(body.get("error").asString()).isEqualTo("rate-limited");
        assertThat(body.get("limit").asString()).isEqualTo(limit);
        assertThat(body.get("message").asString()).startsWith(messageStart);
        long retryAfter = Long.parseLong(refused.headers().firstValue("Retry-After").orElseThrow());
        assertThat(retryAfter).as("until midnight UTC at most").isBetween(1L, DAY);
    }

    private HttpResponse<String> submit(String forwardedFor, String url) throws Exception {
        String body = JSON.writeValueAsString(Map.of("url", url));
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v1/audits"))
                        .timeout(Duration.ofSeconds(30))
                        .header("Content-Type", "application/json")
                        .header("X-Forwarded-For", forwardedFor)
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }
}
