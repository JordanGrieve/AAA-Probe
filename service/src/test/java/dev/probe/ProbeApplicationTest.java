package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.nio.file.Path;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * End to end: starts the real application with real arguments, as {@code java -jar} would,
 * and a real headless Chromium. Uses local files so it needs no network.
 *
 * <p>{@code @ExtendWith(OutputCaptureExtension.class)} captures System.out and System.err
 * and hands them to each test as a {@link CapturedOutput}.
 */
@ExtendWith(OutputCaptureExtension.class)
class ProbeApplicationTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();

    /** Runs the whole app and returns its exit code, like the shell would see it. */
    private static int runApp(String... args) {
        return SpringApplication.exit(SpringApplication.run(ProbeApplication.class, args));
    }

    @Test
    void printsTheReportAsJsonOnStdout(CapturedOutput output) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/pages/titled.html").toURI();

        int code = runApp(page.toString());

        assertThat(code).isEqualTo(0);
        // readTree parses JSON into a generic tree, like JSON.parse; it fails if stdout is not pure JSON.
        JsonNode report = JSON.readTree(output.getOut());
        assertThat(report.at("/target/title").asString()).isEqualTo("Probe test page");
        assertThat(report.at("/summary/failed").asInt()).isZero();
    }

    @Test
    void theSelfTestPageReportsItsBrokenGreyWithAVerifiedFix(CapturedOutput output) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/probes/selftest/contrast.html").toURI();

        int code = runApp(page.toString());

        assertThat(code).isEqualTo(0);
        JsonNode report = JSON.readTree(output.getOut());
        JsonNode grey = null;
        for (JsonNode finding : report.get("failed")) {
            if (finding.get("ink").asString().equals("#777777")) {
                grey = finding;
            }
        }
        assertThat(grey).as("the #777777 finding").isNotNull();
        assertThat(grey.at("/fixes/0/level").asString()).isEqualTo("AA");
        assertThat(grey.at("/fixes/0/colour").asString()).isEqualTo("#767676");
        assertThat(grey.at("/fixes/0/measuredRatio").asDouble()).isGreaterThanOrEqualTo(4.5);
    }

    @Test
    void reportsAPageThatCannotLoadWithExitCodeOne(CapturedOutput output) {
        URI missing = Path.of("does-not-exist", "nowhere.html").toAbsolutePath().toUri();

        int code = runApp(missing.toString());

        assertThat(code).isEqualTo(1);
        assertThat(output.getErr()).contains("Could not load " + missing + ": net::ERR_FILE_NOT_FOUND");
        assertThat(output.getOut()).isEmpty();
    }
}
