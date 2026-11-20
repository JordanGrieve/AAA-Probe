package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.InkReport.Limitation;
import dev.probe.probes.contrast.InkReport.LimitationKind;
import dev.probe.probes.contrast.InkReport.SkippedText;
import dev.probe.probes.contrast.InkReport.TextInk;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Runs the contrast probe against pages/ink.html in real Chromium and checks every case
 * the page declares. The browser starts once for the whole class (@BeforeAll), because
 * starting Chromium is the slow part.
 */
class ContrastProbeInkTest {

    private static final int CHANNEL_TOLERANCE = 2;
    private static final double ALPHA_TOLERANCE = 0.01;

    /** For each selector the probe produced: how many elements it matches, and which case. */
    private static final String RESOLVE_SELECTORS = """
            selectors => {
              const cases = Array.from(document.querySelectorAll('[data-case]'));
              return {
                cases: cases.map(e => ({
                  name: e.dataset.case,
                  ink: e.dataset.expectInk ?? null,
                  skip: e.dataset.expectSkip ?? null,
                })),
                found: selectors.map(selector => {
                  const matches = document.querySelectorAll(selector);
                  return {
                    selector,
                    matches: matches.length,
                    caseIndex: matches.length === 1 ? cases.indexOf(matches[0]) : -1,
                  };
                }),
              };
            }
            """;

    record Case(String name, String ink, String skip) {}

    record Found(String selector, int matches, int caseIndex) {}

    record Resolution(List<Case> cases, List<Found> found) {}

    private static final JsonMapper JSON = JsonMapper.builder().build();

    private static InkReport report;
    private static Resolution resolution;

    @BeforeAll
    static void scanFixture() throws Exception {
        URI page = ContrastProbeInkTest.class.getResource("/pages/ink.html").toURI();
        ContrastProbe probe = new ContrastProbe(JSON);

        new PageLoader().withPage(page, p -> {
            report = probe.measureInk(p);
            List<String> selectors = allSelectors(report);
            resolution = JSON.convertValue(p.evaluate(RESOLVE_SELECTORS, selectors), new TypeReference<Resolution>() {});
            return null;
        });
    }

    private static List<String> allSelectors(InkReport report) {
        List<String> selectors = new ArrayList<>();
        report.texts().forEach(t -> selectors.add(t.selector()));
        report.skipped().forEach(s -> selectors.add(s.selector()));
        return selectors;
    }

    @Test
    void everyReportedSelectorMatchesExactlyOneDeclaredCase() {
        assertThat(resolution.found())
                .allSatisfy(found -> {
                    assertThat(found.matches()).as("elements matched by %s", found.selector()).isEqualTo(1);
                    assertThat(found.caseIndex()).as("%s is a declared case", found.selector()).isNotNegative();
                });
    }

    /**
     * @TestFactory builds one test per case at run time, so each case shows up with its own
     * name and pass/fail in the report, like generating `it(...)` calls in a loop in Jest.
     */
    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        List<Case> cases = resolution.cases();
        return IntStream.range(0, cases.size())
                .mapToObj(i -> DynamicTest.dynamicTest(cases.get(i).name(), () -> checkCase(i, cases.get(i))));
    }

    private void checkCase(int caseIndex, Case expected) {
        List<String> selectors = resolution.found().stream()
                .filter(f -> f.caseIndex() == caseIndex)
                .map(Found::selector)
                .toList();
        assertThat(selectors).as("report entries for this case").hasSize(1);
        String selector = selectors.getFirst();

        if (expected.ink() != null) {
            TextInk measured = report.texts().stream()
                    .filter(t -> t.selector().equals(selector))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("expected ink " + expected.ink() + " but it was skipped: "
                            + report.skipped().stream().filter(s -> s.selector().equals(selector)).toList()));
            String[] parts = expected.ink().split(" ");
            assertThat(measured.ink().r()).as("red").isCloseTo(Integer.parseInt(parts[0]), within(CHANNEL_TOLERANCE));
            assertThat(measured.ink().g()).as("green").isCloseTo(Integer.parseInt(parts[1]), within(CHANNEL_TOLERANCE));
            assertThat(measured.ink().b()).as("blue").isCloseTo(Integer.parseInt(parts[2]), within(CHANNEL_TOLERANCE));
            assertThat(measured.ink().alpha()).as("alpha").isCloseTo(Double.parseDouble(parts[3]), within(ALPHA_TOLERANCE));
        } else {
            SkippedText skipped = report.skipped().stream()
                    .filter(s -> s.selector().equals(selector))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("expected skip '" + expected.skip() + "' but it was measured"));
            assertThat(JSON.convertValue(skipped.reason(), String.class)).isEqualTo(expected.skip());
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
