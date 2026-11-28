package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.jobs.AuditJobs;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Serving screenshots, over real HTTP: how long a browser may keep one, and the hourly budget on
 * the bytes of screenshots served to everyone together (10 KB here), so downloading the same
 * images again and again can't run up the bill. Each request comes from another address, so the
 * per-client limit (api.RequestLimit, tested in RequestLimitTest) stays out of the way. Profile api
 * only; the audits are stored straight into the queue's table.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "probe.api.trusted-proxy-hops=1", "probe.api.screenshot-bytes.hourly-max=10KB", "probe.retention=30d"})
@ActiveProfiles("api")
class ScreenshotLimitsTest {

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

    private final HttpClient http = HttpClient.newHttpClient();
    private int clients;

    @BeforeEach
    void startClean() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM rate_limits").update();
    }

    /** An audit's screenshots never change, so a browser may keep them as long as the audit is kept (30 days). */
    @Test
    void aBrowserMayKeepAScreenshotAsLongAsTheAuditIsKept() throws Exception {
        UUID id = finishedAudit(new byte[1000], new byte[500]);

        for (String path : new String[] {"/screenshot", "/screenshot-320"}) {
            HttpResponse<byte[]> answer = get("/v1/audits/" + id + path);
            assertThat(answer.statusCode()).isEqualTo(200);
            assertThat(answer.headers().firstValue("Cache-Control")).as(path).hasValue("private, max-age=2592000, immutable");
        }
    }

    /**
     * 4 KB images against a 10 KB hour: the third is still sent (8 KB had gone before it), then
     * the budget is used up and both kinds of screenshot are refused with a 429 until the hour ends.
     */
    @Test
    void screenshotsServedInAnHourStopAtTheBudget() throws Exception {
        UUID id = finishedAudit(new byte[4096], new byte[1024]);
        for (int i = 0; i < 3; i++) {
            assertThat(get("/v1/audits/" + id + "/screenshot").statusCode()).isEqualTo(200);
        }

        HttpResponse<byte[]> refused = get("/v1/audits/" + id + "/screenshot");

        assertThat(refused.statusCode()).isEqualTo(429);
        JsonNode body = JSON.readTree(refused.body());
        assertThat(body.get("error").asString()).isEqualTo("rate-limited");
        assertThat(body.get("limit").asString()).isEqualTo("busy");
        assertThat(body.get("message").asString())
                .startsWith("WCAG Checker has sent as many screenshots as it can this hour. Try again in ");
        assertThat(Long.parseLong(refused.headers().firstValue("Retry-After").orElseThrow())).isBetween(1L, 3600L);
        assertThat(get("/v1/audits/" + id + "/screenshot-320").statusCode()).isEqualTo(429);
        assertThat(get("/v1/audits/" + UUID.randomUUID() + "/screenshot").statusCode()).as("still not found").isEqualTo(404);
    }

    /** Stores a done audit with these screenshots, as a worker would. */
    private UUID finishedAudit(byte[] jpeg, byte[] reflowJpeg) {
        UUID id = jobs.insert("https://example.com/");
        AuditJobs.Claim claim = jobs.claim().orElseThrow();
        assertThat(claim.id()).isEqualTo(id);
        assertThat(jobs.finish(claim, "{}", jpeg, reflowJpeg)).isTrue();
        return id;
    }

    private HttpResponse<byte[]> get(String path) throws Exception {
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path))
                        .timeout(Duration.ofSeconds(30))
                        .header("X-Forwarded-For", "198.51.100." + (clients++ % 250))
                        .build(),
                HttpResponse.BodyHandlers.ofByteArray());
    }
}
