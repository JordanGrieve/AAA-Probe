package dev.probe;

import dev.probe.guard.UrlGuard;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * What the hosted scanner's tests share: one real Postgres for the whole test run, and a URL
 * guard that also lets through the local {@link PageServer}.
 *
 * <p>Testcontainers starts Postgres in Docker the first time this class is used (Docker must be
 * running) and removes it when the JVM exits. Postgres 17, as on Neon.
 */
public final class ScannerTestSupport {

    /**
     * postgres:17-alpine, pinned by digest, the same as deploy/local/compose.yaml's. Dependabot
     * can't update it: PinnedImagesTest says how to move it to a newer image.
     *
     * <p>Room for 400 connections, not Postgres's 100: Spring keeps every test class's context,
     * and its pool of 10, open for the whole run (ScannerTestSupportTest). fsync stays off, as in
     * Testcontainers' own command, which this one replaces: nothing here needs to survive a crash.
     */
    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer(
            "postgres@sha256:f9cf3e1f0066f0eb0c48707d864f0ac5941e9ff454a072077d97a4d278d07d73")
            .withCommand("postgres", "-c", "fsync=off", "-c", "max_connections=400");

    static {
        POSTGRES.start();
    }

    private ScannerTestSupport() {}

    /** Points Spring at the container. Call from a test class's {@code @DynamicPropertySource} method. */
    public static void database(DynamicPropertyRegistry registry) {
        registry.add("spring.datasource.url", POSTGRES::getJdbcUrl);
        registry.add("spring.datasource.username", POSTGRES::getUsername);
        registry.add("spring.datasource.password", POSTGRES::getPassword);
    }

    static String jdbcUrl() {
        return POSTGRES.getJdbcUrl();
    }

    static String username() {
        return POSTGRES.getUsername();
    }

    static String password() {
        return POSTGRES.getPassword();
    }

    /**
     * {@code @Primary} makes Spring choose {@link PageServerGuard} over the real {@link UrlGuard}
     * bean, for the API's check and the worker's. Tests only.
     */
    @TestConfiguration
    static class LetThePageServerThrough {

        @Bean
        @Primary
        UrlGuard pageServerGuard() {
            return new PageServerGuard();
        }
    }
}

