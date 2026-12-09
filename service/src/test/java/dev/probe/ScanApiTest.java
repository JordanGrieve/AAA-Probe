package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.jobs.AuditJobs;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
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
 * The scanner end to end over real HTTP, as the viewer will call it: profile local (the API and
 * an in-process worker), a real Postgres (Testcontainers), a real Chromium, and fixture pages
 * served by {@link PageServer}. The contract is FRONTEND-PLAN.md §5.
 *
 * <p>{@code @SpringBootTest(webEnvironment = RANDOM_PORT)} starts the whole application with its
 * web server on a free port, which {@code @LocalServerPort} hands to the test.
 */
// These tests submit far more than the rate limit allows; RateLimitTest tests the limit.
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = "probe.api.rate-limit.max=1000")
@ActiveProfiles("local")
@Import(ScannerTestSupport.LetThePageServerThrough.class)
class ScanApiTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    /** A real scan of a small page takes a few seconds; this is the most a test waits. */
    private static final Duration SCAN_WAIT = Duration.ofSeconds(120);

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

    @BeforeEach
    void emptyTheQueue() {
        db.sql("DELETE FROM audits").update();
    }

    /**
     * Lets the in-process worker finish what this test submitted before the next test (or the
     * next test class, which shares the database) starts, so it never claims their audits.
     */
    @AfterEach
    void waitForTheWorker() throws InterruptedException {
        // Queued audits are dropped rather than waited for (some tests queue one with no worker
        // launched); then the worker's current audit is left to finish, and it finds nothing more.
        db.sql("DELETE FROM audits WHERE status = 'queued'").update();
        long deadline = System.nanoTime() + SCAN_WAIT.toNanos();
        while (db.sql("SELECT count(*) FROM audits WHERE status = 'running'").query(Long.class).single() > 0
                && System.nanoTime() < deadline) {
            Thread.sleep(100);
        }
        db.sql("DELETE FROM audits").update();
    }

    @Test
    void aSubmittedPageIsScannedAndItsReportAndScreenshotAreServed() throws Exception {
        HttpResponse<String> submitted = post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\"}");

        assertThat(submitted.statusCode()).isEqualTo(202);
        JsonNode body = JSON.readTree(submitted.body());
        assertThat(body.get("status").asString()).isEqualTo("queued");
        String id = body.get("id").asString();
        assertThat(UUID.fromString(id)).isNotNull();

        JsonNode audit = waitUntilFinished(id);
        assertThat(audit.get("status").asString()).as("audit %s", audit).isEqualTo("done");
        assertThat(audit.get("url").asString()).isEqualTo(PageServer.url("/pages/titled.html"));
        assertThat(audit.get("stage").isNull()).isTrue();
        assertThat(audit.get("failure").isNull()).isTrue();
        assertThat(audit.get("createdAt").isString()).as("an ISO-8601 time").isTrue();
        assertThat(audit.get("finishedAt").isString()).isTrue();
        JsonNode report = audit.get("report");
        ReportSchemaTest.assertMatchesSchema(report);
        assertThat(report.at("/target/title").asString()).isEqualTo("Probe test page");
        assertThat(report.at("/evidence/file").asString()).isEqualTo("screenshot.jpg");
        assertThat(audit.get("screenshot").asString()).isEqualTo("/v1/audits/" + id + "/screenshot");

        HttpResponse<byte[]> screenshot = http.send(request(audit.get("screenshot").asString()).build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(screenshot.statusCode()).isEqualTo(200);
        assertThat(screenshot.headers().firstValue("Content-Type")).hasValue("image/jpeg");
        BufferedImage image = ImageIO.read(new ByteArrayInputStream(screenshot.body()));
        assertThat(image.getWidth()).isEqualTo(report.at("/evidence/width").asInt()).isEqualTo(1280);
        assertThat(image.getHeight()).isEqualTo(report.at("/evidence/height").asInt());

        // The reflow check's own screenshot, 320 pixels wide, at its own address.
        assertThat(report.at("/reflow/evidence/file").asString()).isEqualTo("screenshot-320.jpg");
        assertThat(audit.get("reflowScreenshot").asString()).isEqualTo("/v1/audits/" + id + "/screenshot-320");
        HttpResponse<byte[]> narrow = http.send(request(audit.get("reflowScreenshot").asString()).build(),
                HttpResponse.BodyHandlers.ofByteArray());
        assertThat(narrow.statusCode()).isEqualTo(200);
        assertThat(narrow.headers().firstValue("Content-Type")).hasValue("image/jpeg");
        BufferedImage narrowImage = ImageIO.read(new ByteArrayInputStream(narrow.body()));
        assertThat(narrowImage.getWidth()).isEqualTo(report.at("/reflow/evidence/width").asInt()).isEqualTo(320);
    }

    /** The same page again within ten minutes, even written differently, is the same audit: no second browser. */
    @Test
    void theSameUrlWithinTheCacheWindowGetsTheSameAudit() throws Exception {
        String url = PageServer.url("/pages/titled.html");
        HttpResponse<String> first = post("{\"url\": \"" + url + "\"}");
        HttpResponse<String> again = post("{\"url\": \"" + url + "#top\"}");
        HttpResponse<String> other = post("{\"url\": \"" + url + "?v=2\"}");

        assertThat(first.statusCode()).isEqualTo(202);
        assertThat(again.statusCode()).isEqualTo(200);
        String id = JSON.readTree(first.body()).get("id").asString();
        assertThat(JSON.readTree(again.body()).get("id").asString()).isEqualTo(id);
        assertThat(JSON.readTree(again.body()).has("status")).isTrue();
        assertThat(other.statusCode()).as("a different query is a different page").isEqualTo(202);
        assertThat(JSON.readTree(other.body()).get("id").asString()).isNotEqualTo(id);
        assertThat(rows()).isEqualTo(2);
    }

    /** HANDOFF §9: the resolved address is checked; nothing is queued for a refused one. */
    @ParameterizedTest
    @ValueSource(strings = {"http://127.0.0.1/", "http://169.254.169.254/latest/meta-data/", "http://10.0.0.5/",
        "https://10.1.2.3/admin", "http://localhost/", "http://[::1]/", "http://192.168.0.1/"})
    void refusesAnAddressAScanMustNeverReach(String url) throws Exception {
        HttpResponse<String> response = post("{\"url\": \"" + url + "\"}");

        assertThat(response.statusCode()).isEqualTo(400);
        JsonNode body = JSON.readTree(response.body());
        assertThat(body.get("error").asString()).isEqualTo("blocked-address");
        assertThat(body.get("message").asString()).contains("which WCAG Checker doesn't scan");
        assertThat(rows()).isZero();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"url\": \"ftp://example.com/\"}", "{\"url\": \"file:///etc/passwd\"}",
        "{\"url\": \"https://example.com:8443/\"}", "{\"url\": \"not a url\"}", "{\"url\": \"\"}", "{}",
        "{\"url\": 42}", "not json", ""})
    void refusesWhatIsNotAnHttpUrlOnAStandardPort(String body) throws Exception {
        HttpResponse<String> response = post(body);

        assertThat(response.statusCode()).isEqualTo(400);
        assertThat(JSON.readTree(response.body()).get("error").asString()).isEqualTo("invalid-url");
        assertThat(rows()).isZero();
    }

    /** {@code pages} is a whole number from 1 to 5; anything else is refused before the address is looked at. */
    @ParameterizedTest
    @ValueSource(strings = {"6", "0", "-1", "2.5", "\"2\"", "true", "[5]", "{}", "99999999999"})
    void refusesAskingForPagesOtherThanOneToFive(String pages) throws Exception {
        HttpResponse<String> response = post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\", \"pages\": " + pages + "}");

        assertThat(response.statusCode()).isEqualTo(400);
        JsonNode body = JSON.readTree(response.body());
        assertThat(body.get("error").asString()).isEqualTo("invalid-pages");
        assertThat(body.get("message").asString()).isEqualTo("Ask for 1 to 5 pages.");
        assertThat(rows()).isZero();
    }

    @Test
    void anAuditThatDoesNotExistIsNotFound() throws Exception {
        UUID queued = jobs.insert(PageServer.url("/pages/titled.html"));
        List<String> paths = List.of("/v1/audits/" + UUID.randomUUID(), "/v1/audits/not-a-uuid",
                "/v1/audits/" + UUID.randomUUID() + "/screenshot", "/v1/audits/" + queued + "/screenshot");

        List<String> answers = new ArrayList<>();
        for (String path : paths) {
            HttpResponse<String> response = http.send(request(path).build(), HttpResponse.BodyHandlers.ofString());
            answers.add(response.statusCode() + " " + JSON.readTree(response.body()).get("error").asString());
        }

        assertThat(answers).containsOnly("404 not-found").hasSize(4);
    }

    /** Every field of the contract is there from the start, null until it applies. */
    @Test
    void aQueuedAuditHasEveryFieldOfTheContract() throws Exception {
        UUID id = jobs.insert(PageServer.url("/pages/titled.html"));

        HttpResponse<String> response = http.send(request("/v1/audits/" + id).build(), HttpResponse.BodyHandlers.ofString());

        assertThat(response.statusCode()).isEqualTo(200);
        JsonNode audit = JSON.readTree(response.body());
        assertThat(audit.propertyNames()).containsExactlyInAnyOrder(
                "id", "url", "status", "stage", "createdAt", "finishedAt", "failure", "report", "screenshot",
                "reflowScreenshot");
        assertThat(audit.get("status").asString()).isEqualTo("queued");
        for (String empty : List.of("stage", "finishedAt", "failure", "report", "screenshot", "reflowScreenshot")) {
            assertThat(audit.get(empty).isNull()).as(empty).isTrue();
        }
    }

    /** CORS: the viewer's origin may call the API from a browser; another site's may not. */
    @Test
    void onlyTheViewersOriginMayCallFromABrowser() throws Exception {
        HttpResponse<String> viewer = http.send(preflight("http://localhost:3000"), HttpResponse.BodyHandlers.ofString());
        HttpResponse<String> other = http.send(preflight("https://elsewhere.example"), HttpResponse.BodyHandlers.ofString());

        assertThat(viewer.statusCode()).isEqualTo(200);
        assertThat(viewer.headers().firstValue("Access-Control-Allow-Origin")).hasValue("http://localhost:3000");
        assertThat(other.statusCode()).isEqualTo(403);
        assertThat(other.headers().firstValue("Access-Control-Allow-Origin")).isEmpty();
    }

    private HttpRequest preflight(String origin) {
        return request("/v1/audits")
                .method("OPTIONS", HttpRequest.BodyPublishers.noBody())
                .header("Origin", origin)
                .header("Access-Control-Request-Method", "POST")
                .header("Access-Control-Request-Headers", "content-type")
                .build();
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).timeout(Duration.ofSeconds(30));
    }

    private HttpResponse<String> post(String body) throws Exception {
        return http.send(request("/v1/audits")
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }

    /** Polls GET as the viewer does, until the audit is done or failed. */
    private JsonNode waitUntilFinished(String id) throws Exception {
        long deadline = System.nanoTime() + SCAN_WAIT.toNanos();
        JsonNode audit;
        do {
            Thread.sleep(250);
            HttpResponse<String> response = http.send(request("/v1/audits/" + id).build(), HttpResponse.BodyHandlers.ofString());
            assertThat(response.statusCode()).isEqualTo(200);
            audit = JSON.readTree(response.body());
        } while (audit.get("status").asString().matches("queued|running") && System.nanoTime() < deadline);
        return audit;
    }

    private long rows() {
        return db.sql("SELECT count(*) FROM audits").query(Long.class).single();
    }
}
