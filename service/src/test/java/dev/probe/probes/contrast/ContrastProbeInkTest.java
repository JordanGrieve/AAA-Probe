package dev.probe.probes.contrast;

import static dev.probe.probes.contrast.FixtureCases.jsonName;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import dev.probe.probes.contrast.InkReport.Limitation;
import dev.probe.probes.contrast.InkReport.LimitationKind;
import dev.probe.probes.contrast.InkReport.SkippedText;
import dev.probe.probes.contrast.InkReport.TextInk;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * Runs part 1 of the contrast probe (ink) against pages/ink.html in real Chromium and checks
 * every case the page declares. The browser starts once for the whole class (@BeforeAll),
 * because starting Chromium is the slow part.
 */
class ContrastProbeInkTest {

    private static final int CHANNEL_TOLERANCE = 2;
    private static final double ALPHA_TOLERANCE = 0.01;

    private static InkReport report;
    private static Resolution resolution;

    @BeforeAll
    static void scanFixture() throws Exception {
        URI page = ContrastProbeInkTest.class.getResource("/pages/ink.html").toURI();
        ContrastProbe probe = new ContrastProbe(FixtureCases.JSON);

        new PageLoader().withPage(page, p -> {
            report = probe.measureInk(p);
            List<String> selectors = new ArrayList<>();
            report.texts().forEach(t -> selectors.add(t.selector()));
            report.skipped().forEach(s -> selectors.add(s.selector()));
            resolution = FixtureCases.resolve(p, selectors);
            return null;
        });
    }

    @Test
    void everyReportedSelectorMatchesExactlyOneDeclaredCase() {
        resolution.assertEverySelectorMatchesOneCase();
    }

    /**
     * @TestFactory builds one test per case at run time, so each case shows up with its own
     * name and pass/fail in the report, like generating `it(...)` calls in a loop in Jest.
     */
    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        return resolution.perCase(ContrastProbeInkTest::checkCase);
    }

    private static void checkCase(Case expected, String selector) {
        Map<String, String> expect = expected.expectOnly(Set.of("ink", "skip"));
        assertThat(expect.containsKey("ink") != expect.containsKey("skip"))
                .as("case '%s' declares exactly one of data-expect-ink and data-expect-skip", expected.name())
                .isTrue();
        String expectedInk = expect.get("ink");
        if (expectedInk != null) {
            TextInk measured = report.texts().stream()
                    .filter(t -> t.selector().equals(selector))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("expected ink " + expectedInk + " but it was skipped: "
                            + report.skipped().stream().filter(s -> s.selector().equals(selector)).toList()));
            String[] parts = expectedInk.split(" ");
            assertThat(measured.ink().r()).as("red").isCloseTo(Integer.parseInt(parts[0]), within(CHANNEL_TOLERANCE));
            assertThat(measured.ink().g()).as("green").isCloseTo(Integer.parseInt(parts[1]), within(CHANNEL_TOLERANCE));
            assertThat(measured.ink().b()).as("blue").isCloseTo(Integer.parseInt(parts[2]), within(CHANNEL_TOLERANCE));
            assertThat(measured.ink().alpha()).as("alpha").isCloseTo(Double.parseDouble(parts[3]), within(ALPHA_TOLERANCE));
        } else {
            SkippedText skipped = report.skipped().stream()
                    .filter(s -> s.selector().equals(selector))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError(
                            "expected skip '" + expected.expect().get("skip") + "' but it was measured"));
            assertThat(jsonName(skipped.reason())).isEqualTo(expected.expect().get("skip"));
        }
    }

    @Test
    void listsShadowRootsAndFramesItDidNotLookInside() {
        assertThat(report.limitations())
                .containsExactlyInAnyOrder(
                        new Limitation(LimitationKind.SHADOW_ROOT, 1),
                        new Limitation(LimitationKind.FRAME, 1));
    }
}
