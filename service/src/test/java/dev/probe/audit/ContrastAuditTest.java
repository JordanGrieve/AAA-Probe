package dev.probe.audit;

import static dev.probe.probes.contrast.FixtureCases.jsonName;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.Fix;
import dev.probe.audit.AuditReport.FixGroup;
import dev.probe.audit.AuditReport.GroupFix;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.NotTested;
import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.ContrastProbe;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/** Runs the whole contrast audit on pages/audit.html: sorting, fixes and fix verification. */
class ContrastAuditTest {

    private static AuditReport report;
    private static Resolution resolution;

    @BeforeAll
    static void audit() throws Exception {
        URI page = ContrastAuditTest.class.getResource("/pages/audit.html").toURI();
        ContrastAudit audit = new ContrastAudit(new ContrastProbe(FixtureCases.JSON));

        new PageLoader().withPage(page, p -> {
            report = audit.run(p, page);
            List<String> selectors = new ArrayList<>();
            report.failed().forEach(f -> selectors.add(f.selector()));
            report.needsHuman().forEach(h -> selectors.add(h.selector()));
            report.exempt().forEach(e -> selectors.add(e.selector()));
            report.notTested().forEach(n -> selectors.add(n.selector()));
            resolution = FixtureCases.resolve(p, selectors);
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
        Map<String, String> expect = expected.expectOnly(Set.of(
                "state", "criteria", "fix-aa", "fix-aaa", "property", "unavailable", "exemption", "reason"));
        String state = required(expect, "state");
        if (state.equals("fine")) {
            assertThat(selectors).as("text that meets both levels is in no list").isEmpty();
        } else {
            assertThat(selectors).as("report entries for this case").hasSize(1);
            checkListed(state, selectors.getFirst(), expect);
        }
    }

    /** Fixture attributes this test relies on must be present; a missing one fails loudly. */
    private static String required(Map<String, String> expect, String key) {
        String value = expect.get(key);
        if (value == null) {
            throw new IllegalArgumentException("Fixture case is missing data-expect-" + key);
        }
        return value;
    }

    private static void checkListed(String state, String selector, Map<String, String> expect) {
        switch (state) {
            case "failed" -> checkFailed(find(report.failed(), ContrastFinding::selector, selector, state), expect);
            case "exempt" -> assertThat(jsonName(find(report.exempt(), ContrastFinding::selector, selector, state).exemption()))
                    .isEqualTo(expect.get("exemption"));
            case "needs-human" -> assertThat(jsonName(find(report.needsHuman(), HumanReview::selector, selector, state).reason()))
                    .isEqualTo(expect.get("reason"));
            case "not-tested" -> assertThat(jsonName(find(report.notTested(), NotTested::selector, selector, state).reason()))
                    .isEqualTo(expect.get("reason"));
            default -> throw new IllegalArgumentException("Unknown data-expect-state: " + state);
        }
    }

    private static <T> T find(List<T> list, Function<T, String> selectorOf, String selector, String state) {
        return list.stream()
                .filter(item -> selectorOf.apply(item).equals(selector))
                .findFirst()
                .orElseThrow(() -> new AssertionError(selector + " is not in the " + state + " list"));
    }

    private static void checkFailed(ContrastFinding finding, Map<String, String> expect) {
        assertThat(finding.criteria()).isEqualTo(List.of(required(expect, "criteria").split(" ")));
        checkFix(finding, "AA", required(expect, "fix-aa"), finding.requiredAa());
        checkFix(finding, "AAA", required(expect, "fix-aaa"), finding.requiredAaa());
        if (expect.containsKey("property")) {
            assertThat(finding.fixes()).isNotEmpty().allSatisfy(fix -> assertThat(fix.property()).isEqualTo(expect.get("property")));
        }
        String unavailable = finding.unavailableFixes().stream()
                .map(u -> u.level() + ":" + jsonName(u.reason()))
                .collect(Collectors.joining(" "));
        assertThat(unavailable).as("unavailable fixes").isEqualTo(expect.getOrDefault("unavailable", ""));
    }

    /** expected: an exact colour, "any" (some verified fix), or "none" (no fix shown). */
    private static void checkFix(ContrastFinding finding, String level, String expected, double required) {
        Optional<Fix> fix = finding.fixes().stream().filter(f -> f.level().equals(level)).findFirst();
        if (expected.equals("none")) {
            assertThat(fix).as(level + " fix").isEmpty();
        } else {
            assertThat(fix).as(level + " fix").isPresent();
            assertThat(fix.get().measuredRatio()).as(level + " fix, measured again in the page")
                    .isGreaterThanOrEqualTo(required);
            assertThat(fix.get().css()).isEqualTo(fix.get().property() + ": " + fix.get().colour() + ";");
            assertThat(fix.get().colour()).as(level + " fix colour")
                    .isEqualTo(expected.equals("any") ? fix.get().colour() : expected);
        }
    }

    /**
     * The copyable line is exactly what was verified: the declaration applied to the element.
     * No rule with the generated selector, which could lose to the site's own CSS.
     */
    @Test
    void theCopyableCssIsTheVerifiedDeclaration() {
        ContrastFinding grey = report.failed().stream()
                .filter(f -> f.ink().equals("#777777") && f.unavailableFixes().isEmpty())
                .findFirst()
                .orElseThrow();

        assertThat(grey.fixes()).extracting(Fix::css).containsExactly("color: #767676;", "color: #595959;");
    }

    /**
     * A group of one reuses its text's own verified fix rather than searching and measuring
     * again: the same colours, the same measured ratios.
     */
    @Test
    void aGroupOfOneCarriesItsTextsOwnVerifiedFixes() {
        ContrastFinding red = report.failed().stream().filter(f -> f.text().equals("Red text")).findFirst().orElseThrow();
        FixGroup group = report.fixGroups().stream()
                .filter(g -> g.selectors().equals(List.of(red.selector())))
                .findFirst()
                .orElseThrow();

        assertThat(group.id()).isEqualTo("contrast-ff0000-aa");
        assertThat(group.contrast().fixes()).extracting(GroupFix::level, GroupFix::colour,
                        GroupFix::measuredWorstRatio)
                .containsExactlyElementsOf(red.fixes().stream()
                        .map(f -> tuple(f.level(), f.colour(), f.measuredRatio()))
                        .toList());
        assertThat(group.contrast().fixes()).hasSize(2);
    }

    /** Needs-a-human and exempt text is never grouped; every failure is in exactly one group. */
    @Test
    void onlyFailuresAreGrouped() {
        List<String> grouped = report.fixGroups().stream().flatMap(g -> g.selectors().stream()).sorted().toList();

        assertThat(grouped).isEqualTo(report.failed().stream().map(ContrastFinding::selector).sorted().toList());
    }

    @Test
    void everyListedEntryBelongsToADeclaredCase() {
        assertThat(resolution.found()).allSatisfy(f -> assertThat(f.caseIndex()).as(f.selector()).isNotNegative());
    }

    @Test
    void summaryCountsMatchTheLists() {
        long fine = resolution.cases().stream().filter(c -> c.expect().get("state").equals("fine")).count();

        assertThat(report.summary().failed()).isEqualTo(report.failed().size());
        assertThat(report.summary().needsHuman()).isEqualTo(report.needsHuman().size());
        assertThat(report.summary().exempt()).isEqualTo(report.exempt().size());
        assertThat(report.summary().notTested()).isEqualTo(report.notTested().size());
        assertThat(report.summary().measuredWithoutFailure()).isEqualTo(fine);
    }

    @Test
    void statesItsConditionsAndTheNotice() {
        assertThat(report.notice()).isEqualTo("An automated scan can't show a page is accessible. It shows what was measured.");
        assertThat(report.conditions().browser()).startsWith("Chromium ");
        assertThat(report.conditions().colorScheme()).isEqualTo("light");
        assertThat(report.conditions().colorSchemeTookEffect()).as("the page saw prefers-color-scheme: light").isTrue();
        assertThat(report.target().title()).isEqualTo("Audit fixture");
    }

    @Test
    void neverClaimsCompliance() {
        String json = FixtureCases.JSON.writeValueAsString(report).toLowerCase();
        assertThat(Arrays.asList("compliant", "compliance", "passes wcag", "conform"))
                .allSatisfy(word -> assertThat(json).doesNotContain(word));
    }
}
