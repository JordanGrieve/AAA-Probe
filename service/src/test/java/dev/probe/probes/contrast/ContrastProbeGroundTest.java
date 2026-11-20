package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/** Runs the full contrast probe (ink and ground) against pages/ground.html in real Chromium. */
class ContrastProbeGroundTest {

    private static ContrastReport report;
    private static Resolution resolution;

    @BeforeAll
    static void scanFixture() throws Exception {
        URI page = ContrastProbeGroundTest.class.getResource("/pages/ground.html").toURI();
        ContrastProbe probe = new ContrastProbe(FixtureCases.JSON);

        new PageLoader().withPage(page, p -> {
            report = probe.measure(p);
            resolution = FixtureCases.resolve(p, selectors(report));
            return null;
        });
    }

    static List<String> selectors(ContrastReport report) {
        List<String> selectors = new ArrayList<>();
        report.texts().forEach(t -> selectors.add(t.selector()));
        report.skipped().forEach(s -> selectors.add(s.selector()));
        return selectors;
    }

    @Test
    void everyReportedSelectorMatchesExactlyOneDeclaredCase() {
        resolution.assertEverySelectorMatchesOneCase();
    }

    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        return resolution.perCase((expected, selector) -> ContrastCaseChecks.check(report, expected, selector));
    }

    @Test
    void recordsTheViewportAndHowManyScreenshotsItTook() {
        assertThat(report.conditions().viewportWidth()).isEqualTo(1280);
        assertThat(report.conditions().viewportHeight()).isEqualTo(720);
        // One for the top of the page, at least one more after scrolling below the fold.
        assertThat(report.conditions().screenshots()).isBetween(2, ContrastProbe.MAX_SCREENSHOTS);
    }
}
