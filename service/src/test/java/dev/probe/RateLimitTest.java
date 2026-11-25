package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.RateLimits;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The abuse limits on POST /v1/audits, over real HTTP: the per-client rate limit (here 3 per
 * window), the queue-length cap (here 5), who counts as the client, and the request shield. The
 * daily, per-site and everyone limits are in DailyLimitsTest. Profile api only, so no
 * worker runs and what is queued stays queued. The API is told it sits behind one proxy, as on
 * Cloud Run, so each test picks its client with X-Forwarded-For.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "probe.api.rate-limit.max=3", "probe.api.rate-limit.window=10m", "probe.api.trusted-proxy-hops=1",
    "probe.api.max-queued=5"})
@ActiveProfiles("api")
@Import(ScannerTestSupport.LetThePageServerThrough.class)
class RateLimitTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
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
    private int pages;

    @BeforeEach
    void startClean() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM rate_limits").update();
    }

    @Test
    void theFourthScanFromOneClientIsRefusedWithRetryAfter() throws Exception {
        for (int i = 0; i < 3; i++) {
            assertThat(submit("203.0.113.7", newPage()).statusCode()).isEqualTo(202);
        }

        HttpResponse<String> refused = submit("203.0.113.7", newPage());

        assertThat(refused.statusCode()).isEqualTo(429);
        JsonNode body = JSON.readTree(refused.body());
        assertThat(body.get("error").asString()).isEqualTo("rate-limited");
        assertThat(body.get("message").asString()).startsWith("Too many scans from your address. Try again in ");
        assertThat(body.get("limit").asString()).isEqualTo("address");
        long retryAfter = Long.parseLong(refused.headers().firstValue("Retry-After").orElseThrow());
        assertThat(retryAfter).isBetween(1L, 600L);
        assertThat(jobs.queued()).as("nothing queued for the refused one").isEqualTo(3);
    }

    @Test
    void eachClientHasItsOwnLimit() throws Exception {
        for (int i = 0; i < 3; i++) {
            submit("203.0.113.7", newPage());
        }

        assertThat(submit("203.0.113.8", newPage()).statusCode()).isEqualTo(202);
    }

    /** A cached answer starts no browser, so asking for it again and again costs nothing. */
    @Test
    void cachedAnswersAreNotCounted() throws Exception {
        String page = newPage();
        assertThat(submit("203.0.113.9", page).statusCode()).isEqualTo(202);
        for (int i = 0; i < 5; i++) {
            assertThat(submit("203.0.113.9", page).statusCode()).as("cached").isEqualTo(200);
        }

        assertThat(submit("203.0.113.9", newPage()).statusCode()).isEqualTo(202);
        assertThat(submit("203.0.113.9", newPage()).statusCode()).isEqualTo(202);
        assertThat(submit("203.0.113.9", newPage()).statusCode()).isEqualTo(429);
    }

    /**
     * A URL refused after a DNS lookup still counts (the lookup was made on the client's
     * behalf). One refused without a lookup does not (it cost nothing): a malformed URL, another
     * scheme, a private address written out. So a typo never uses up a visitor's scans.
     */
    @Test
    void lookupsCountButRefusalsWithoutOneDoNot() throws Exception {
        assertThat(submit("203.0.113.10", "not a url").statusCode()).isEqualTo(400);
        assertThat(submit("203.0.113.10", "ftp://example.com/").statusCode()).isEqualTo(400);
        assertThat(submit("203.0.113.10", "http://10.0.0.1/").statusCode()).isEqualTo(400);
        for (int i = 0; i < 3; i++) {
            // .invalid is reserved: it never exists, but finding that out takes a lookup.
            assertThat(submit("203.0.113.10", "https://no-such-site-" + i + ".invalid/").statusCode()).isEqualTo(400);
        }

        assertThat(submit("203.0.113.10", newPage()).statusCode()).isEqualTo(429);
    }

    /**
     * Only the last entry of X-Forwarded-For is believed (one trusted proxy): what a client
     * writes in front of it changes nothing, so inventing addresses does not buy more scans.
     */
    @Test
    void aClientCannotPickItsOwnAddress() throws Exception {
        for (int i = 0; i < 3; i++) {
            submit("198.51.100." + i + ", 203.0.113.11", newPage());
        }

        assertThat(submit("192.0.2.99, 203.0.113.11", newPage()).statusCode()).isEqualTo(429);
    }

    /** IPv6 visitors are counted by their /64, so walking through its addresses does not help. */
    @Test
    void ipv6ClientsAreCountedByTheirNetwork() throws Exception {
        for (int i = 1; i <= 3; i++) {
            submit("2001:db8:1:2::" + i, newPage());
        }

        assertThat(submit("2001:db8:1:2:ffff::1", newPage()).statusCode()).isEqualTo(429);
        assertThat(submit("2001:db8:1:3::1", newPage()).statusCode()).as("another network").isEqualTo(202);
    }

    /**
     * With the queue full, everyone is told to come back later, with the contract's 429 and a
     * Retry-After, rather than the queue growing without end.
     */
    @Test
    void aFullQueueRefusesNewScans() throws Exception {
        for (int i = 0; i < 5; i++) {
            jobs.insert(newPage());
        }

        HttpResponse<String> refused = submit("203.0.113.12", newPage());

        assertThat(refused.statusCode()).isEqualTo(429);
        assertThat(JSON.readTree(refused.body()).get("message").asString())
                .isEqualTo("WCAG Checker is busy with other scans. Try again in 60 seconds.");
        assertThat(JSON.readTree(refused.body()).get("limit").asString()).isEqualTo("busy");
        assertThat(refused.headers().firstValue("Retry-After")).hasValue("60");
        assertThat(jobs.queued()).isEqualTo(5);
    }

    /**
     * Several API instances share the count, because it lives in Postgres: twenty requests from
     * one client at the same moment, each on its own connection as separate instances would be,
     * and exactly the limit get through.
     */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void theLimitHoldsAcrossInstances() throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService instances = Executors.newFixedThreadPool(20);
        List<Future<Optional<Duration>>> answers = new ArrayList<>();
        for (int i = 0; i < 20; i++) {
            answers.add(instances.submit(() -> {
                assertThat(start.await(30, TimeUnit.SECONDS)).isTrue();
                return rateLimits.take("203.0.113.13", 5, Duration.ofMinutes(10));
            }));
        }
        start.countDown();
        int allowed = 0;
        for (Future<Optional<Duration>> answer : answers) {
            if (answer.get(30, TimeUnit.SECONDS).isEmpty()) {
                allowed++;
            }
        }
        instances.shutdown();

        assertThat(allowed).isEqualTo(5);
    }

    /**
     * A body far bigger than a URL and a token is refused before anything reads it, and so is
     * one sent without a length, whose size can't be known until it has been read.
     */
    @Test
    void aBodyBiggerThanAScanNeedsIsRefusedUnread() throws Exception {
        String huge = JSON.writeValueAsString(java.util.Map.of("url", newPage(), "turnstileToken", "x".repeat(9000)));
        HttpResponse<String> tooBig = post(HttpRequest.BodyPublishers.ofString(huge));
        assertThat(tooBig.statusCode()).isEqualTo(413);
        assertThat(JSON.readTree(tooBig.body()).get("message").asString()).isEqualTo("That request is bigger than a scan needs.");

        String small = JSON.writeValueAsString(java.util.Map.of("url", newPage()));
        HttpResponse<String> unknownLength = post(HttpRequest.BodyPublishers.fromPublisher(HttpRequest.BodyPublishers.ofString(small)));
        assertThat(unknownLength.statusCode()).isEqualTo(411);

        assertThat(jobs.queued()).isZero();
        assertThat(db.sql("SELECT count(*) FROM rate_limits").query(Long.class).single()).as("nothing counted").isZero();
    }

    /** Every answer tells the browser not to guess its type, and to send no referrer from it. */
    @Test
    void answersCarryTheShieldHeaders() throws Exception {
        HttpResponse<String> answer = http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v1/audits/nothing")).build(),
                HttpResponse.BodyHandlers.ofString());

        assertThat(answer.statusCode()).isEqualTo(404);
        assertThat(answer.headers().firstValue("X-Content-Type-Options")).hasValue("nosniff");
        assertThat(answer.headers().firstValue("Referrer-Policy")).hasValue("no-referrer");
    }

    private HttpResponse<String> post(HttpRequest.BodyPublisher body) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v1/audits"))
                        .timeout(Duration.ofSeconds(30))
                        .header("Content-Type", "application/json")
                        .header("X-Forwarded-For", "203.0.113.14")
                        .POST(body)
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }

    /** A page the test guard lets through, different each time so it is never a cached answer. */
    private String newPage() {
        return PageServer.url("/pages/titled.html?n=" + (pages++));
    }

    private HttpResponse<String> submit(String forwardedFor, String url) throws Exception {
        String body = JSON.writeValueAsString(java.util.Map.of("url", url));
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v1/audits"))
                        .timeout(Duration.ofSeconds(30))
                        .header("Content-Type", "application/json")
                        .header("X-Forwarded-For", forwardedFor)
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }
}
