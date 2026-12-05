package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.zaxxer.hikari.HikariDataSource;
import dev.probe.jobs.ProdDatabase;
import dev.probe.jobs.WorkerLauncher;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.DriverManager;
import java.sql.SQLException;
import javax.sql.DataSource;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * The API as it starts on Cloud Run (profiles api and prod), against a Postgres that, like Neon,
 * speaks TLS. Its certificate is self-signed, so the test sets {@code probe.db.sslmode=require}
 * (encrypt, don't check), the way out the prod settings allow; one test shows the default,
 * verify-full, refuses that certificate. Neon's real certificate is checked on the real deploy.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles({"api", "prod"})
class ProdProfileTest {

    /**
     * postgres:17, the Debian image: it ships a self-signed "snakeoil" certificate that Postgres
     * can serve. Pinned by digest; Dependabot can't update it: PinnedImagesTest says how to move it.
     */
    private static final PostgreSQLContainer TLS_POSTGRES = new PostgreSQLContainer(
            "postgres@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9")
            .withCommand("postgres", "-c", "ssl=on",
                    "-c", "ssl_cert_file=/etc/ssl/certs/ssl-cert-snakeoil.pem",
                    "-c", "ssl_key_file=/etc/ssl/private/ssl-cert-snakeoil.key");

    static {
        TLS_POSTGRES.start();
    }

    /** Neon's shape: one URL with the user and password in it. */
    private static String neonStyleUrl() {
        // Testcontainers' URL may already have a query (?loggerLevel=OFF).
        String url = TLS_POSTGRES.getJdbcUrl();
        return url + (url.contains("?") ? "&" : "?") + "user=" + TLS_POSTGRES.getUsername() + "&password=" + TLS_POSTGRES.getPassword();
    }

    @DynamicPropertySource
    static void production(DynamicPropertyRegistry registry) {
        registry.add("PROBE_DB_URL", ProdProfileTest::neonStyleUrl);
        registry.add("PROBE_DB_SSLMODE", () -> "require");
        registry.add("PROBE_GCP_PROJECT", () -> "probe-test-1");
        registry.add("PROBE_GCP_REGION", () -> "europe-west2");
        registry.add("PROBE_TURNSTILE_SECRET", () -> "the-bot-check-secret");
    }

    @LocalServerPort
    int port;

    @Autowired
    WorkerLauncher launcher;

    @Autowired
    DataSource dataSource;

    @Autowired
    JdbcClient db;

    @Test
    void startsTheCloudRunLauncherAndTheSmallPool() {
        assertThat(launcher.getClass().getSimpleName()).isEqualTo("CloudRunJobLauncher");
        assertThat(dataSource).isInstanceOfSatisfying(HikariDataSource.class, pool -> {
            assertThat(pool.getMaximumPoolSize()).isEqualTo(4);
            assertThat(pool.getMinimumIdle()).isZero();
            assertThat(pool.getJdbcUrl()).contains("sslmode=require");
        });
    }

    @Test
    void migratedTheDatabase() {
        assertThat(db.sql("SELECT count(*) FROM worker_launches").query(Long.class).single()).isZero();
    }

    /** pg_stat_ssl says, for this very connection, whether it is encrypted. */
    @Test
    void itsConnectionsAreEncrypted() {
        assertThat(db.sql("SELECT ssl FROM pg_stat_ssl WHERE pid = pg_backend_pid()").query(Boolean.class).single()).isTrue();
    }

    /** By default the certificate must be one Java trusts, for this host name: a self-signed one is refused. */
    @Test
    void byDefaultAnUntrustedCertificateIsRefused() {
        assertThatThrownBy(() -> DriverManager.getConnection(ProdDatabase.pooled(neonStyleUrl(), "verify-full")).close())
                .isInstanceOf(SQLException.class)
                .hasMessageContaining("SSL");
    }

    /**
     * In production the bot check is not optional: started without its secret, the API stops
     * at once and says which setting is missing, rather than running with the check off.
     */
    @Test
    void theApiRefusesToStartWithoutTheBotChecksSecret() {
        assertThatThrownBy(() -> SpringApplication.run(ProbeApplication.class,
                "--spring.profiles.active=api,prod", "--server.port=0",
                "--PROBE_DB_URL=" + neonStyleUrl(), "--PROBE_DB_SSLMODE=require",
                "--PROBE_GCP_PROJECT=probe-test-1", "--PROBE_GCP_REGION=europe-west2",
                "--PROBE_TURNSTILE_SECRET=").close())
                .hasStackTraceContaining("PROBE_TURNSTILE_SECRET is empty");
    }

    @Test
    void healthChecksAnswerWithoutDetails() throws Exception {
        assertThat(get("/readyz")).isEqualTo("200 {\"status\":\"UP\"}");
        assertThat(get("/livez")).isEqualTo("200 {\"status\":\"UP\"}");
        assertThat(get("/actuator/env")).startsWith("404");
    }

    private String get(String path) throws Exception {
        try (HttpClient http = HttpClient.newHttpClient()) {
            HttpResponse<String> response = http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(),
                    HttpResponse.BodyHandlers.ofString());
            return response.statusCode() + " " + response.body();
        }
    }
}
