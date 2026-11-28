package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.Heading;
import dev.probe.audit.AuditReport.Landmark;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.Structure;
import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import dev.probe.probes.structure.StructureProbe;
import java.net.URI;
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

/**
 * The page structure check (headings and landmarks) on its self-test pages
 * (probes/selftest/structure*.html), which declare their cases in HTML, in a real Chromium.
 */
class StructureAuditTest {

    private static final StructureAudit AUDIT = new StructureAudit(new StructureProbe(FixtureCases.JSON));

    private static Structure structure;
    private static Resolution resolution;

    private record Reported(String rule, String state, String selector) {}

    private static List<Reported> reported;

    private static URI page(String name) throws Exception {
        return StructureAuditTest.class.getResource("/probes/selftest/" + name).toURI();
    }

    @BeforeAll
    static void readTheSelfTestPage() throws Exception {
        new PageLoader().withPage(page("structure.html"), p -> {
            structure = AUDIT.run(p);
            reported = new ArrayList<>();
            structure.needsHuman().forEach(f -> reported.add(new Reported(f.rule(), "needs-human", f.selector())));
            resolution = FixtureCases.resolve(p, reported.stream().map(Reported::selector).distinct().toList());
            return null;
        });
    }

    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        List<Case> cases = resolution.cases();
        return IntStream.range(0, cases.size()).mapToObj(i -> DynamicTest.dynamicTest(
                cases.get(i).name(), () -> check(cases.get(i), resolution.selectorsFor(i))));
    }

    private static void check(Case expected, List<String> selectors) {
        Map<String, String> expect = expected.expectOnly(Set.of("rule", "state", "none"));
        List<Reported> forCase = reported.stream().filter(r -> selectors.contains(r.selector())).toList();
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
    void outlinesTheShownHeadingsInOrderWithTheirLevels() {
        assertThat(structure.headings()).extracting(Heading::level, Heading::text).containsExactly(
                org.assertj.core.groups.Tuple.tuple(1, "Structure fixture"),
                org.assertj.core.groups.Tuple.tuple(2, "Section"),
                org.assertj.core.groups.Tuple.tuple(4, "Too deep"),
                org.assertj.core.groups.Tuple.tuple(3, "Back up"),
                org.assertj.core.groups.Tuple.tuple(2, ""),
                org.assertj.core.groups.Tuple.tuple(2, "Pictured heading"),
                org.assertj.core.groups.Tuple.tuple(1, "Another top heading"));
    }

    @Test
    void listsTheLandmarksWithTheRoleAndNameScreenReadersGet() {
        assertThat(structure.landmarks()).extracting(Landmark::role, Landmark::name).containsExactly(
                org.assertj.core.groups.Tuple.tuple("banner", ""),
                org.assertj.core.groups.Tuple.tuple("navigation", "Main"),
                org.assertj.core.groups.Tuple.tuple("main", ""),
                org.assertj.core.groups.Tuple.tuple("search", "Search the site"),
                org.assertj.core.groups.Tuple.tuple("contentinfo", ""));
    }

    @Test
    void eachFindingSaysWhatWasReadAndWhichCriteria() {
        RuleFinding skip = finding(structure, "heading-level-skip");
        assertThat(skip.probe()).isEqualTo("structure");
        assertThat(skip.criteria()).containsExactly("1.3.1");
        assertThat(skip.level()).isEqualTo("A");
        assertThat(skip.messages().getFirst()).isEqualTo(
                "It is a level 4 heading straight after a level 2 heading (“Section”), so level 3 is skipped.");
        assertThat(skip.about().rule()).isEqualTo("heading-level-skip");
        assertThat(finding(structure, "heading-empty").criteria()).containsExactly("1.3.1", "2.4.6");
        assertThat(structure.rulesRun()).containsExactly("heading-level-skip", "heading-empty", "heading-one",
                "landmark-main", "content-outside-landmarks");
    }

    @Test
    void aPageWithNoLevel1HeadingAndNoLandmarksIsReportedForBoth() throws Exception {
        new PageLoader().withPage(page("structure-bare.html"), p -> {
            Structure bare = AUDIT.run(p);
            assertThat(bare.landmarks()).isEmpty();
            assertThat(finding(bare, "heading-one").selector()).isEqualTo("html");
            assertThat(finding(bare, "heading-one").messages().getFirst())
                    .isEqualTo("The page has no level 1 heading, so no heading says what the whole page is about.");
            assertThat(finding(bare, "landmark-main").messages().getFirst()).isEqualTo(
                    "The page has no main landmark, so people using a screen reader can't jump straight to its main content.");
            assertThat(bare.needsHuman()).extracting(RuleFinding::rule).doesNotContain("content-outside-landmarks");
            return null;
        });
    }

    /** No verdict words in what the report says, the same list the viewer holds its text to. */
    @Test
    void saysWhatItReadWithoutAVerdict() {
        Pattern verdict = Pattern.compile(
                "\\b(complian(t|ce)|conform(s|ant|ance)?|pass(es|ed|ing)?|accessible|scor(e|es|ed|ing)|badges?)\\b|\\d\\s*%",
                Pattern.CASE_INSENSITIVE);
        List<String> said = new ArrayList<>();
        structure.needsHuman().forEach(f -> {
            said.add(f.description());
            said.addAll(f.messages());
            said.add(f.about().summary());
            said.add(f.about().affects());
        });
        assertThat(said).isNotEmpty().noneMatch(s -> verdict.matcher(s).find());
    }

    private static RuleFinding finding(Structure s, String rule) {
        return s.needsHuman().stream().filter(f -> f.rule().equals(rule)).findFirst().orElseThrow();
    }
}
