package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.summary.Reports;
import java.awt.image.BufferedImage;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import javax.imageio.ImageIO;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.api.io.TempDir;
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
        assertThat(report.get("evidence").isNull()).as("no screenshot was asked for").isTrue();
    }

    /**
     * {@code --screenshot} writes the JPEG and the report (still on stdout) names it by file
     * name only, with a box for each finding it can draw: the axe self-test's image inside an
     * iframe gets none, the ones on the page itself do.
     */
    @Test
    void writesTheScreenshotTheReportNames(CapturedOutput output, @TempDir Path folder) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/probes/selftest/axe.html").toURI();
        Path file = folder.resolve("page-001.jpg");

        int code = runApp(page.toString(), "--screenshot", file.toString());

        assertThat(code).isEqualTo(0);
        JsonNode report = JSON.readTree(output.getOut());
        assertThat(report.at("/evidence/file").asString()).isEqualTo("page-001.jpg");
        assertThat(report.at("/evidence/width").asInt()).isEqualTo(1280);
        assertThat(report.at("/evidence/clipped").asBoolean()).isFalse();
        byte[] jpeg = Files.readAllBytes(file);
        assertThat(jpeg.length).isGreaterThan(1000);
        BufferedImage image = ImageIO.read(file.toFile());
        assertThat(image.getWidth()).isEqualTo(1280);
        assertThat(image.getHeight()).isEqualTo(report.at("/evidence/height").asInt()).isBetween(720, 15_000);

        Map<String, JsonNode> boxes = new HashMap<>();
        report.at("/axe/failed").forEach(f -> boxes.put(f.get("selector").asString(), f.get("box")));
        assertThat(boxes.get("iframe >>> frame >>> #framed").isNull()).as("the image inside the iframe").isTrue();
        List<String> drawn = boxes.entrySet().stream().filter(e -> e.getValue().isObject()).map(Map.Entry::getKey).toList();
        assertThat(drawn).as("findings on the page itself").hasSize(boxes.size() - 1);
        report.get("failed").forEach(f -> assertThat(f.at("/box/width").asDouble()).isPositive());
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

    /**
     * The GitHub Action's whole path without GitHub: scan a real page, store the result the way
     * action.yml does, then summarise. Proves the summary reads the JSON the CLI really writes.
     */
    @Test
    void summarisesARealReport(CapturedOutput output, @TempDir Path results) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/pages/audit.html").toURI();
        assertThat(runApp(page.toString())).isEqualTo(0);
        String report = output.getOut();
        Reports.writePage(results, 1, page.toString(), 0, report, "");

        int code = runApp("summary", results.toString());

        assertThat(code).isEqualTo(4);
        String summary = output.getOut().substring(report.length());
        assertThat(summary)
                .contains("## Probe")
                .contains("| Grey 777 | `html > body > p:nth-of-type(1)` | 4.47:1 | AA 4.5:1, AAA 7:1 | `color: #767676;` | `color: #595959;` |")
                .contains("#### Contrast: needs a human (2)")
                .contains("- hidden: 1");
    }

    /** axe-core's results land in the report and the summary, with the version that produced them. */
    @Test
    void reportsAxeFindingsFromTheAxeSelfTest(CapturedOutput output, @TempDir Path results) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/probes/selftest/axe.html").toURI();
        assertThat(runApp(page.toString())).isEqualTo(0);
        String json = output.getOut();

        JsonNode report = JSON.readTree(json);
        assertThat(report.at("/axe/version").asString()).isEqualTo("4.14.1");
        List<String> failedRules = new ArrayList<>();
        report.at("/axe/failed").forEach(f -> failedRules.add(f.get("rule").asString() + " " + f.get("level").asString()));
        assertThat(failedRules).containsExactlyInAnyOrder("button-name A", "image-alt A", "image-alt A", "label A");
        assertThat(report.at("/axe/needsHuman/0/rule").asString()).isEqualTo("identical-links-same-purpose");

        Reports.writePage(results, 1, page.toString(), 0, json, "");
        assertThat(runApp("summary", "--fail-on", "AA", results.toString())).isEqualTo(4);
        assertThat(output.getOut().substring(json.length()))
                .contains("#### Other WCAG rules: failed (4)")
                .contains("#### Other WCAG rules: needs a human (1)");
    }

    /**
     * A page that fades its sections in as they scroll into view, as real sites do. Probe settles
     * it first, so the grey text at the very bottom is measured at full opacity: failed, at the
     * grey's own ratio, rather than "transparent" or a translucent group for a person to judge.
     */
    @Test
    void measuresContentThatAppearsOnScroll(CapturedOutput output) throws Exception {
        URI page = ProbeApplicationTest.class.getResource("/pages/reveal.html").toURI();

        assertThat(runApp(page.toString())).isEqualTo(0);

        JsonNode report = JSON.readTree(output.getOut());
        List<String> notTested = new ArrayList<>();
        report.get("notTested").forEach(n -> notTested.add(n.get("selector").asString() + " " + n.get("reason").asString()));
        assertThat(notTested).as("nothing skipped").isEmpty();
        assertThat(report.get("needsHuman")).as("nothing left for a person").isEmpty();
        assertThat(report.get("failed")).hasSize(1);
        assertThat(report.at("/failed/0/selector").asString()).isEqualTo("#grey");
        assertThat(report.at("/failed/0/ratio").asDouble()).isBetween(4.47, 4.48);
        assertThat(report.at("/conditions/waitedFor").asString())
                .isEqualTo("load event, a scroll to the bottom and back, and animations finishing, with 1 endless animation paused");
        assertThat(report.at("/conditions/settled/reachedBottom").asBoolean()).isTrue();
        assertThat(report.at("/conditions/settled/animationsStillRunning").asInt()).isZero();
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
