package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * The deadline ends the whole process, so it is tested by starting the CLI as a separate
 * process (a child JVM on the same classpath) against a page that hangs.
 */
class ProbeTimeoutTest {

    /** Generous: the child needs a few seconds to start the JVM and Chromium before the 5s limit runs out. */
    private static final int WAIT_SECONDS = 60;

    @Test
    void aPageThatBlocksItsMainThreadIsStoppedAtTheDeadline(@TempDir Path temp) throws Exception {
        URI page = ProbeTimeoutTest.class.getResource("/pages/hang.html").toURI();
        Path stdout = temp.resolve("out.txt");
        Path stderr = temp.resolve("err.txt");
        String java = Path.of(System.getProperty("java.home"), "bin", "java").toString();

        Process process = new ProcessBuilder(
                        java,
                        "-Dprobe.timeout=5s",
                        "-cp", System.getProperty("java.class.path"),
                        ProbeApplication.class.getName(),
                        page.toString())
                .redirectOutput(stdout.toFile())
                .redirectError(stderr.toFile())
                .start();
        boolean exited = process.waitFor(WAIT_SECONDS, TimeUnit.SECONDS);
        if (!exited) {
            process.destroyForcibly();
        }

        assertThat(exited).as("the CLI exited by itself within %ss", WAIT_SECONDS).isTrue();
        assertThat(process.exitValue()).isEqualTo(3);
        assertThat(Files.readString(stderr, StandardCharsets.UTF_8)).contains("Audit stopped after 5s (probe.timeout)");
        assertThat(Files.readString(stdout, StandardCharsets.UTF_8)).as("no partial JSON").isEmpty();
    }
}
