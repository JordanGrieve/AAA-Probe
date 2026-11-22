package dev.probe;

import dev.probe.guard.UrlGuard;
import java.net.URI;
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
final class ScannerTestSupport {

    private static final PostgreSQLContainer POSTGRES = new PostgreSQLContainer("postgres:17-alpine");

    static {
        POSTGRES.start();
    }

    private ScannerTestSupport() {}

    /** Points Spring at the container. Call from a test class's {@code @DynamicPropertySource} method. */
    static void database(DynamicPropertyRegistry registry) {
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
     * The fixture pages are served from 127.0.0.1 on a random port, which the real guard rightly
     * refuses twice over. This guard lets exactly that server through and hands every other URL
     * to the real rules, so the refusal tests still test the real thing. {@code @Primary} makes
     * Spring choose it over the real {@link UrlGuard} bean. Tests only.
     */
    @TestConfiguration
    static class LetThePageServerThrough {

        @Bean
        @Primary
        UrlGuard pageServerGuard() {
            return new UrlGuard() {
                @Override
                public URI check(String raw) {
                    if (raw != null && raw.startsWith(PageServer.origin() + "/")) {
                        return UrlGuard.normalise(URI.create(raw));
                    }
                    return super.check(raw);
                }
            };
        }
    }
}
