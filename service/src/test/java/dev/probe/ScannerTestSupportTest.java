package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Statement;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;

/**
 * The one Postgres every hosted-scanner test shares has room for all of them at once.
 *
 * <p>Spring keeps each test class's application context open for the rest of the run, so it can
 * reuse it, and each context keeps a Hikari pool of 10 connections (the default; only the prod
 * profile makes it smaller). With Postgres's default of 100 connections, ten such classes filled
 * it, and the next application to start failed with "sorry, too many clients already": on
 * 5 December 2026 that was {@code AuditQueueTest}'s worker, on a PR that changed no Java.
 */
class ScannerTestSupportTest {

    private static final Path TESTS = Path.of("src", "test", "java");

    /** Hikari's default pool size, which every test context uses. */
    private static final int POOL = 10;

    /** Postgres keeps these for superusers (superuser_reserved_connections' default). */
    private static final int RESERVED = 3;

    @Test
    void postgresHasRoomForEveryTestContextsPool() throws IOException, SQLException {
        long contexts;
        try (Stream<Path> files = Files.walk(TESTS)) {
            contexts = files.filter(file -> file.toString().endsWith(".java"))
                    // This file names both forms below, and starts no context.
                    .filter(file -> !file.endsWith("ScannerTestSupportTest.java"))
                    .map(ScannerTestSupportTest::read)
                    .filter(text -> text.contains("ScannerTestSupport.database(")
                            || text.contains("ScannerTestSupport::database"))
                    .count();
        }
        // Without its list the bound below would pass on nothing: these ten were here when this
        // test was written.
        assertThat(contexts).as("test classes that share the database").isGreaterThanOrEqualTo(10);

        int max;
        try (Connection connection = DriverManager.getConnection(ScannerTestSupport.jdbcUrl(),
                        ScannerTestSupport.username(), ScannerTestSupport.password());
                Statement statement = connection.createStatement();
                ResultSet result = statement.executeQuery("SHOW max_connections")) {
            assertThat(result.next()).isTrue();
            max = Integer.parseInt(result.getString(1));
        }

        // One more pool than there are classes: AuditQueueTest starts a worker application of
        // its own while the cached contexts stay open. And one connection for this test.
        long needed = (contexts + 1) * POOL + RESERVED + 1;
        assertThat(max)
                .as("Postgres's max_connections for %d test contexts", contexts)
                .isGreaterThanOrEqualTo((int) needed);
    }

    private static String read(Path file) {
        try {
            return Files.readString(file);
        } catch (IOException e) {
            throw new IllegalStateException("Could not read " + file, e);
        }
    }
}
