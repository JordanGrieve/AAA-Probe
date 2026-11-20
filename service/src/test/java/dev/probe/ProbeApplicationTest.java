package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;

/**
 * End to end: starts the real application with real arguments, as {@code java -jar} would,
 * and a real headless Chromium. Uses local files so it needs no network.
 *
 * <p>{@code @ExtendWith(OutputCaptureExtension.class)} captures System.out and System.err
 * and hands them to each test as a {@link CapturedOutput}.
 */
@ExtendWith(OutputCaptureExtension.class)
class ProbeApplicationTest {

    /** Runs the whole app and returns its exit code, like the shell would see it. */
    private static int runApp(String... args) {
        return SpringApplication.exit(SpringApplication.run(ProbeApplication.class, args));
    }

    @Test
    void printsTheTitleOfALocalPage(CapturedOutput output) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/pages/titled.html").toURI();

        int code = runApp(page.toString());

        assertThat(code).isEqualTo(0);
        assertThat(output.getOut()).contains("Probe test page");
    }

    @Test
    void reportsAPageThatCannotLoadWithExitCodeOne(CapturedOutput output) {
        URI missing = Path.of("does-not-exist", "nowhere.html").toAbsolutePath().toUri();

        int code = runApp(missing.toString());

        assertThat(code).isEqualTo(1);
        assertThat(output.getErr()).contains("Could not load " + missing + ": net::ERR_FILE_NOT_FOUND");
    }
}
