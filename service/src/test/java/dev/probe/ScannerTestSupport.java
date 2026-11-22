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

    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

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

