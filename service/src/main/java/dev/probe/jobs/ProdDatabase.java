package dev.probe.jobs;

import com.zaxxer.hikari.HikariDataSource;
import java.net.URI;
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.sql.DataSource;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.flyway.autoconfigure.FlywayDataSource;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.Primary;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.datasource.DriverManagerDataSource;

/**
 * The database connections in production (profile prod): Neon Postgres, from one JDBC URL kept in
 * Secret Manager ({@code PROBE_DB_URL}). Copy it from Neon's dashboard: Connect, "Connection
 * pooling" on, language Java. It looks like
 * {@code jdbc:postgresql://ep-name-123456-pooler.eu-west-2.aws.neon.tech/neondb?user=…&password=…&sslmode=require}.
 *
 * <ul>
 *   <li><b>The application</b> uses that pooled address ({@code -pooler}): Neon's connection
 *       pooler (PgBouncer in transaction mode) lets many short-lived Cloud Run instances share a
 *       few real connections. The queue's advisory lock lasts one transaction
 *       ({@code pg_advisory_xact_lock}), which transaction pooling supports.</li>
 *   <li><b>Flyway</b> (the migrations, at startup) uses the direct address, the same without
 *       {@code -pooler}: it holds a session-level advisory lock while it migrates, which
 *       transaction pooling does not support (Neon's Flyway guide says to use a direct
 *       connection).</li>
 *   <li><b>TLS</b> is always on and the server's certificate is checked against Java's trusted
 *       authorities and its name ({@code sslmode=verify-full}), whatever the URL said. Neon's own
 *       {@code sslmode=require} encrypts but would accept any certificate.</li>
 * </ul>
 *
 * <p>{@code @Configuration} classes create beans with their {@code @Bean} methods. Defining a
 * {@code DataSource} here replaces the one Spring Boot would build from
 * {@code spring.datasource.url}; {@code @FlywayDataSource} marks the one Flyway should use.
 */
@Configuration(proxyBeanMethods = false)
@Profile("prod")
public class ProdDatabase {

    private static final Logger log = LoggerFactory.getLogger(ProdDatabase.class);

    static final String PREFIX = "jdbc:postgresql://";
    static final String POOLER_SUFFIX = "-pooler";
    /** Checks the server's certificate with the JVM's trusted authorities (pgjdbc's own default looks in ~/.postgresql). */
    static final String JAVA_TRUST = "org.postgresql.ssl.DefaultJavaSSLFactory";
    private static final Set<String> SSL_MODES = Set.of("verify-full", "require");

    /**
     * The pool the application uses. {@code @ConfigurationProperties} then applies the
     * {@code spring.datasource.hikari.*} settings (pool size, timeouts) to it.
     */
    @Bean
    @Primary
    @ConfigurationProperties("spring.datasource.hikari")
    HikariDataSource dataSource(@Value("${probe.db.url}") String url, @Value("${probe.db.sslmode:verify-full}") String sslMode) {
        HikariDataSource pool = new HikariDataSource();
        pool.setJdbcUrl(pooled(url, sslMode));
        if (!host(url).contains(POOLER_SUFFIX + ".")) {
            log.warn("PROBE_DB_URL is Neon's direct address, not the pooled one (-pooler): it works, but uses more connections");
        }
        return pool;
    }

    /** Flyway's connection: the direct address, opened once at startup, so no pool. */
    @Bean
    @FlywayDataSource
    DataSource flywayDataSource(@Value("${probe.db.url}") String url, @Value("${probe.db.sslmode:verify-full}") String sslMode) {
        // DriverManager finds the Postgres driver from the URL; it is only on the run-time classpath.
        return new DriverManagerDataSource(direct(pooled(url, sslMode)));
    }

    /**
     * The URL with TLS settings that check the server: {@code sslmode} set to {@code sslMode}.
     * verify-full (the default) checks the certificate against Java's trusted authorities and
     * the host name. require only encrypts, and is allowed only as a way out if that check ever
     * fails; it leaves out Java's trust (which would check the certificate chain anyway).
     * Every other parameter (user, password, channelBinding) is kept as it was.
     */
    public static String pooled(String url, String sslMode) {
        if (url == null || !url.startsWith(PREFIX)) {
            throw new IllegalArgumentException("PROBE_DB_URL must be a JDBC URL starting " + PREFIX
                    + " (Neon's dashboard: Connect, then Java)");
        }
        String mode = sslMode.strip().toLowerCase(Locale.ROOT);
        if (!SSL_MODES.contains(mode)) {
            throw new IllegalArgumentException("probe.db.sslmode must be verify-full or require, not " + sslMode);
        }
        int query = url.indexOf('?');
        String base = query < 0 ? url : url.substring(0, query);
        // Keeps the order of the parameters; a later one with the same name replaces an earlier one.
        Map<String, String> parameters = new LinkedHashMap<>();
        if (query >= 0) {
            for (String pair : url.substring(query + 1).split("&")) {
                if (!pair.isEmpty()) {
                    int equals = pair.indexOf('=');
                    parameters.put(equals < 0 ? pair : pair.substring(0, equals), equals < 0 ? "" : pair.substring(equals + 1));
                }
            }
        }
        parameters.put("sslmode", mode);
        if (mode.equals("verify-full")) {
            parameters.put("sslfactory", JAVA_TRUST);
        } else {
            parameters.remove("sslfactory");
        }
        StringBuilder result = new StringBuilder(base).append('?');
        parameters.forEach((name, value) -> result.append(name).append('=').append(value).append('&'));
        return result.substring(0, result.length() - 1);
    }

    /** The same URL with Neon's direct host: {@code ep-name-pooler.region…} becomes {@code ep-name.region…}. */
    public static String direct(String url) {
        String host = host(url);
        int dot = host.indexOf('.');
        String endpoint = dot < 0 ? host : host.substring(0, dot);
        if (!endpoint.endsWith(POOLER_SUFFIX)) {
            return url;
        }
        String directHost = endpoint.substring(0, endpoint.length() - POOLER_SUFFIX.length()) + (dot < 0 ? "" : host.substring(dot));
        int at = url.indexOf(host, PREFIX.length());
        return url.substring(0, at) + directHost + url.substring(at + host.length());
    }

    private static String host(String url) {
        // "jdbc:" is not part of a URI Java can read; what follows it is.
        String host = URI.create(url.substring("jdbc:".length())).getHost();
        if (host == null) {
            throw new IllegalArgumentException("PROBE_DB_URL has no host name");
        }
        return host;
    }
}
