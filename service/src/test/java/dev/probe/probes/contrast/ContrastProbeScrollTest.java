package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.ContrastReport.TextContrast;
import dev.probe.probes.contrast.InkReport.SkippedText;
import java.net.URI;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * How the probe scrolls to text on pages/scroll-containers.html: it may scroll the window and
 * containers a visitor can scroll, never a container with overflow hidden, and it leaves every
 * scroll position as it found it, so what comes after (the evidence screenshot and its boxes)
 * sees the page a visitor sees.
 */
class ContrastProbeScrollTest {

    private static final String POSITIONS = "() => ({"
            + " clipped: document.querySelector('#clipped').scrollTop,"
            + " panel: document.querySelector('#panel').scrollTop,"
            + " window: window.scrollY,"
            + " inClip: document.querySelector('#in-clip').getBoundingClientRect().top + window.scrollY })";

    private static ContrastReport report;
    private static Map<?, ?> before;
    private static Map<?, ?> after;

    @BeforeAll
    static void scan() throws Exception {
        URI page = ContrastProbeScrollTest.class.getResource("/pages/scroll-containers.html").toURI();
        ContrastProbe probe = new ContrastProbe(FixtureCases.JSON);
        new PageLoader().withPage(page, p -> {
            before = (Map<?, ?>) p.evaluate(POSITIONS);
            report = probe.measure(p);
            after = (Map<?, ?>) p.evaluate(POSITIONS);
            return null;
        });
    }

    private static TextContrast measured(String selector) {
        List<TextContrast> matches = report.texts().stream().filter(t -> t.selector().equals(selector)).toList();
        assertThat(matches).as("measured text %s, among %s", selector, report.texts()).hasSize(1);
        return matches.getFirst();
    }

    @Test
    void leavesEveryScrollPositionAsItFoundIt() {
        assertThat(after).isEqualTo(before);
        assertThat(((Number) after.get("clipped")).intValue()).isZero();
    }

    @Test
    void measuresTextInsideAClippedSectionWithoutScrollingIt() {
        assertThat(measured("#in-clip").worstRatio()).isBetween(4.47, 4.48);
    }

    @Test
    void scrollsAPanelAVisitorCanScrollToReachItsText() {
        assertThat(measured("#in-panel").worstRatio()).isBetween(4.47, 4.48);
    }

    @Test
    void neverMeasuresTextAClippedSectionCutsOff() {
        assertThat(report.texts()).noneMatch(t -> t.selector().equals("#out-of-clip"));
        assertThat(report.skipped())
                .filteredOn(s -> s.selector().equals("#out-of-clip"))
                .singleElement()
                .extracting(SkippedText::reason)
                .isEqualTo(SkipReason.OBSCURED_OR_OFFSCREEN);
    }
}
