package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.Reflow;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.browser.PageEvidence;
import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import dev.probe.probes.reflow.ReflowProbe;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.api.io.TempDir;

/**
 * The reflow check (WCAG 1.4.10) on its self-test pages (probes/selftest/reflow*.html), which
 * declare their cases in HTML, in a real Chromium set 320 CSS pixels wide.
 */
class ReflowAuditTest {

    private static final ReflowAudit AUDIT = new ReflowAudit(new ReflowProbe(FixtureCases.JSON), new PageEvidence());

    private static Reflow reflow;
    private static Resolution resolution;

    private record Reported(String rule, String state, String selector) {}

    private static List<Reported> reported;

    private static URI page(String name) throws Exception {
        return ReflowAuditTest.class.getResource("/probes/selftest/" + name).toURI();
    }

    @BeforeAll
    static void checkTheSelfTestPage() throws Exception {
        new PageLoader().withPage(page("reflow.html"), p -> {
            reflow = AUDIT.run(p, null);
            reported = reportedIn(reflow);
            resolution = FixtureCases.resolve(p, reported.stream().map(Reported::selector).distinct().toList());
            return null;
        });
    }

    private static List<Reported> reportedIn(Reflow r) {
        List<Reported> found = new ArrayList<>();
        r.failed().forEach(f -> found.add(new Reported(f.rule(), "failed", f.selector())));
        r.needsHuman().forEach(f -> found.add(new Reported(f.rule(), "needs-human", f.selector())));
        return found;
    }

    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        List<Case> cases = resolution.cases();
        return IntStream.range(0, cases.size()).mapToObj(i -> DynamicTest.dynamicTest(
                cases.get(i).name(), () -> check(cases.get(i), resolution.selectorsFor(i), reported)));
    }

    private static void check(Case expected, List<String> selectors, List<Reported> all) {
        Map<String, String> expect = expected.expectOnly(Set.of("rule", "state", "none"));
        List<Reported> forCase = all.stream().filter(r -> selectors.contains(r.selector())).toList();
        if (expect.containsKey("rule")) {
            assertThat(selectors).as("the element was reported").isNotEmpty();
            assertThat(forCase).as("what WCAG Checker reported for this element")
                    .contains(new Reported(expect.get("rule"), expect.get("state"), selectors.getFirst()));
        }
        if (expect.containsKey("none")) {
            List<String> forbidden = Arrays.asList(expect.get("none").split(" "));
            assertThat(forCase).as("rules that must not report this element").noneMatch(r -> forbidden.contains(r.rule()));
        }
    }

    @Test
    void everythingReportedIsADeclaredCase() {
        assertThat(resolution.found()).allSatisfy(f -> {
            assertThat(f.matches()).as("elements matched by %s", f.selector()).isEqualTo(1);
            assertThat(f.caseIndex()).as("%s is a declared case", f.selector()).isNotNegative();
        });
    }

    @Test
    void measuresThePageAt320PixelsWide() {
        assertThat(reflow.width()).isEqualTo(320);
        assertThat(reflow.pageWidth()).as("the 600px box and its margin").isGreaterThan(600);
        assertThat(reflow.cutOff()).isFalse();
        assertThat(reflow.rulesRun()).containsExactly("reflow");
        assertThat(reflow.evidence()).as("no screenshot was asked for").isNull();
    }

    @Test
    void eachFindingSaysHowFarPastTheEdgeItReaches() {
        RuleFinding box = reflow.failed().stream().filter(f -> f.selector().endsWith("div")).findFirst().orElseThrow();
        assertThat(box.probe()).isEqualTo("reflow");
        assertThat(box.criteria()).containsExactly("1.4.10");
        assertThat(box.level()).isEqualTo("AA");
        assertThat(box.helpUrl()).isEqualTo("https://www.w3.org/WAI/WCAG22/Understanding/reflow.html");
        assertThat(box.messages().getFirst()).isEqualTo(
                "At 320px wide it is 600px wide and reaches 296px past the right edge, so the page scrolls sideways.");
        assertThat(box.about().rule()).isEqualTo("reflow");

        RuleFinding table = reflow.needsHuman().stream().filter(f -> f.selector().endsWith("table")).findFirst().orElseThrow();
        assertThat(table.messages()).last().asString().contains("two dimensions");
    }

    @Test
    void aPageThatHidesWhatPassesTheEdgeIsCutOffNotScrolled() throws Exception {
        new PageLoader().withPage(page("reflow-cut-off.html"), p -> {
            Reflow cut = AUDIT.run(p, null);
            List<Reported> found = reportedIn(cut);
            Resolution cases = FixtureCases.resolve(p, found.stream().map(Reported::selector).distinct().toList());
            for (int i = 0; i < cases.cases().size(); i++) {
                check(cases.cases().get(i), cases.selectorsFor(i), found);
            }
            assertThat(cut.cutOff()).isTrue();
            assertThat(cut.failed().getFirst().messages().getFirst())
                    .isEqualTo("At 320px wide it is 600px wide and reaches 296px past the right edge,"
                            + " where the page cuts it off, so that part can't be seen.");
            return null;
        });
    }

    @Test
    void aPageThatReflowsHasNothingToReport() throws Exception {
        new PageLoader().withPage(page("reflow-fits.html"), p -> {
            Reflow fits = AUDIT.run(p, null);
            assertThat(fits.pageWidth()).isEqualTo(320);
            assertThat(fits.failed()).isEmpty();
            assertThat(fits.needsHuman()).isEmpty();
            return null;
        });
    }

    @Test
    void takesAScreenshotAt320PixelsWithEachFindingsBoxAndPutsTheWindowBack(@TempDir Path folder) throws Exception {
        Path file = folder.resolve("screenshot-320.jpg");
        new PageLoader().withPage(page("reflow.html"), p -> {
            Reflow shot = AUDIT.run(p, file);
            assertThat(shot.evidence().file()).isEqualTo("screenshot-320.jpg");
            assertThat(shot.evidence().width()).as("the whole width the page takes").isEqualTo(shot.pageWidth());
            assertThat(Files.exists(file)).isTrue();
            assertThat(shot.failed()).allSatisfy(f -> assertThat(f.box()).isNotNull());
            assertThat(p.viewportSize().width).as("the window is put back").isEqualTo(PageLoader.VIEWPORT_WIDTH);
            return null;
        });
    }

    /** No verdict words in what the report says, the same list the viewer holds its text to. */
    @Test
    void saysWhatItMeasuredWithoutAVerdict() {
        Pattern verdict = Pattern.compile(
                "\\b(complian(t|ce)|conform(s|ant|ance)?|pass(es|ed|ing)?|accessible|scor(e|es|ed|ing)|badges?)\\b|\\d\\s*%",
                Pattern.CASE_INSENSITIVE);
        List<String> said = new ArrayList<>();
        Stream.concat(reflow.failed().stream(), reflow.needsHuman().stream()).forEach(f -> {
            said.add(f.description());
            said.addAll(f.messages());
            said.add(f.about().summary());
            said.add(f.about().affects());
        });
        assertThat(said).isNotEmpty().noneMatch(s -> verdict.matcher(s).find());
    }
}
