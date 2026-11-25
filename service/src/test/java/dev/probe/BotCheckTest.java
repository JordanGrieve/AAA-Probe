package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import com.sun.net.httpserver.HttpServer;
import dev.probe.jobs.AuditJobs;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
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
 * The bot check on POST /v1/audits (Cloudflare Turnstile), over real HTTP, with a stand-in for
 * Cloudflare's siteverify endpoint on a local port: it accepts the token "good", fails with HTTP
 * 500 for "cloudflare-down", and refuses anything else as Cloudflare would. Profile api only.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "probe.api.turnstile.secret=the-secret-key", "probe.api.trusted-proxy-hops=1"})
@ActiveProfiles("api")
@Import(ScannerTestSupport.LetThePageServerThrough.class)
class BotCheckTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** What the stand-in was sent, one form per call. */
    private static final List<Map<String, String>> VERIFIED = new CopyOnWriteArrayList<>();
    private static final HttpServer CLOUDFLARE = cloudflare();

    @DynamicPropertySource
    static void properties(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
        registry.add("probe.api.turnstile.verify-url",
                () -> "http://127.0.0.1:" + CLOUDFLARE.getAddress().getPort() + "/turnstile/v0/siteverify");
    }

    private static HttpServer cloudflare() {
        try {
            HttpServer server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
            server.createContext("/turnstile/v0/siteverify", exchange -> {
                Map<String, String> form = new HashMap<>();
                for (String pair : new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8).split("&")) {
                    String[] kv = pair.split("=", 2);
                    form.put(URLDecoder.decode(kv[0], StandardCharsets.UTF_8),
                            kv.length > 1 ? URLDecoder.decode(kv[1], StandardCharsets.UTF_8) : "");
                }
                VERIFIED.add(form);
                String token = form.getOrDefault("response", "");
                int status = token.equals("cloudflare-down") ? 500 : 200;
                String body = switch (token) {
                    case "good" -> "{\"success\":true,\"error-codes\":[],\"action\":\"scan\",\"hostname\":\"localhost\"}";
                    // Real tokens, but not from Probe's scan form: another action, another site.
                    case "other-action" -> "{\"success\":true,\"error-codes\":[],\"action\":\"login\",\"hostname\":\"localhost\"}";
                    case "other-site" -> "{\"success\":true,\"error-codes\":[],\"action\":\"scan\",\"hostname\":\"copy.example\"}";
                    case "no-site" -> "{\"success\":true,\"error-codes\":[],\"action\":\"scan\"}";
                    default -> "{\"success\":false,\"error-codes\":[\"invalid-input-response\"]}";
                };
                byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().set("Content-Type", "application/json");
                exchange.sendResponseHeaders(status, bytes.length);
                exchange.getResponseBody().write(bytes);
                exchange.close();
            });
            server.start();
            return server;
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    JdbcClient db;

    @Autowired
    AuditJobs jobs;

    private final HttpClient http = HttpClient.newHttpClient();
    private int pages;

    @BeforeEach
    void startClean() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM rate_limits").update();
        VERIFIED.clear();
    }

    @Test
    void aScanWithAGoodTokenStartsAndTheSecretKeyGoesToCloudflare() throws Exception {
        assertThat(submit(newPage(), "good").statusCode()).isEqualTo(202);

        assertThat(VERIFIED).singleElement().satisfies(form -> {
            assertThat(form).containsEntry("secret", "the-secret-key").containsEntry("response", "good");
        });
        assertThat(jobs.queued()).isEqualTo(1);
    }

    /** Cloudflare also hears who is asking: the visitor's address, worked out as for the rate limit. */
    @Test
    void theVisitorsAddressGoesToCloudflare() throws Exception {
        submit(newPage(), "good");

        assertThat(VERIFIED).singleElement().satisfies(form -> assertThat(form).containsEntry("remoteip", "203.0.113.100"));
    }

    /**
     * A real token from somewhere else is refused: one the widget gave for another action, or on
     * a site that isn't the viewer's (the viewer's sites are the API's allowed origins).
     */
    @Test
    void aTokenFromAnotherActionOrSiteIsRefused() throws Exception {
        for (String token : List.of("other-action", "other-site", "no-site")) {
            assertBotCheckFailed(submit(newPage(), token), "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.");
        }

        assertThat(VERIFIED).hasSize(3);
        assertThat(jobs.queued()).isZero();
    }

    /** No token, or one too long to be Turnstile's, is refused without asking Cloudflare. */
    @Test
    void aScanWithoutATokenIsRefusedWithoutAskingCloudflare() throws Exception {
        assertBotCheckFailed(submit(newPage(), null), "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.");
        assertBotCheckFailed(submit(newPage(), " "), "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.");
        assertBotCheckFailed(submit(newPage(), "x".repeat(2049)), "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.");

        assertThat(VERIFIED).isEmpty();
        assertThat(jobs.queued()).isZero();
    }

    @Test
    void aTokenCloudflareRefusesIsRefused() throws Exception {
        assertBotCheckFailed(submit(newPage(), "made-up"), "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.");

        assertThat(VERIFIED).hasSize(1);
        assertThat(jobs.queued()).isZero();
    }

    /** Fails closed: when Cloudflare can't answer, nothing starts. */
    @Test
    void whenCloudflareCantAnswerNothingStarts() throws Exception {
        assertBotCheckFailed(submit(newPage(), "cloudflare-down"),
                "WCAG Checker couldn't check that a person started this scan just now. Try again in a minute.");

        assertThat(jobs.queued()).isZero();
    }

    /** A cached answer starts nothing, so it needs no token (each token works only once). */
    @Test
    void aCachedAnswerNeedsNoToken() throws Exception {
        String page = newPage();
        assertThat(submit(page, "good").statusCode()).isEqualTo(202);

        assertThat(submit(page, null).statusCode()).isEqualTo(200);
        assertThat(VERIFIED).hasSize(1);
    }

    private static void assertBotCheckFailed(HttpResponse<String> refused, String message) {
        assertThat(refused.statusCode()).isEqualTo(403);
        JsonNode body = JSON.readTree(refused.body());
        assertThat(body.get("error").asString()).isEqualTo("bot-check-failed");
        assertThat(body.get("message").asString()).isEqualTo(message);
        assertThat(body.has("limit")).isFalse();
    }

    private String newPage() {
        return PageServer.url("/pages/titled.html?bot=" + (pages++));
    }

    private HttpResponse<String> submit(String url, String token) throws Exception {
        Map<String, String> fields = new HashMap<>();
        fields.put("url", url);
        if (token != null) {
            fields.put("turnstileToken", token);
        }
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v1/audits"))
                        .timeout(Duration.ofSeconds(30))
                        .header("Content-Type", "application/json")
                        .header("X-Forwarded-For", "203.0.113.100")
                        .POST(HttpRequest.BodyPublishers.ofString(JSON.writeValueAsString(fields)))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }
}
