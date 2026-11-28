package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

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
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The shared limit on POST /v1/audits for a whole network, over real HTTP: each IPv4 /24 and
 * each IPv6 /48 may start probe.api.network-limit.max scans an hour (3 here), on top of each
 * address's own limits, so someone holding a block of addresses can't multiply their scans by
 * it. The other limits are set out of the way. Profile api only, so nothing is scanned.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
    "probe.api.rate-limit.max=100", "probe.api.rate-limit.daily-max=100", "probe.api.site-limit.daily-max=100",
    "probe.api.daily-limit=100", "probe.api.trusted-proxy-hops=1", "probe.api.max-queued=100",
    "probe.api.network-limit.max=3", "probe.api.network-limit.window=1h"})
@ActiveProfiles("api")
@Import(DailyLimitsTest.MadeUpSites.class)
class NetworkLimitsTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    @LocalServerPort
    int port;

    @Autowired
    JdbcClient db;

    private final HttpClient http = HttpClient.newHttpClient();
    private int sites;

    @BeforeEach
    void startClean() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM rate_limits").update();
    }

    @Test
    void anIpv4Slash24StartsAtMostThreeScansAnHour() throws Exception {
        for (int i = 1; i <= 3; i++) {
            assertThat(submit("203.0.113." + i).statusCode()).isEqualTo(202);
        }

        assertRefused(submit("203.0.113.200"));
        assertThat(submit("203.0.114.1").statusCode()).as("another /24").isEqualTo(202);
    }

    /** Three /64s of one /48: each its own address, one network. */
    @Test
    void anIpv6Slash48StartsAtMostThreeScansAnHour() throws Exception {
        for (int i = 1; i <= 3; i++) {
            assertThat(submit("2001:db8:1:" + i + "::1").statusCode()).isEqualTo(202);
        }

        assertRefused(submit("2001:db8:1:ffff::1"));
        assertThat(submit("2001:db8:2:1::1").statusCode()).as("another /48").isEqualTo(202);
    }

    private static void assertRefused(HttpResponse<String> refused) {
        assertThat(refused.statusCode()).isEqualTo(429);
        JsonNode body = JSON.readTree(refused.body());
        assertThat(body.get("limit").asString()).isEqualTo("address");
        assertThat(body.get("message").asString()).startsWith("Too many scans from your network. Try again in ");
        assertThat(refused.headers().firstValue("Retry-After")).isPresent();
    }

    /** A new made-up site each time, so no answer is a cached one. */
    private HttpResponse<String> submit(String forwardedFor) throws Exception {
        String body = JSON.writeValueAsString(Map.of("url", "https://network-" + (sites++) + ".test/"));
        return http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/v1/audits"))
                        .timeout(Duration.ofSeconds(30))
                        .header("Content-Type", "application/json")
                        .header("X-Forwarded-For", forwardedFor)
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }
}
