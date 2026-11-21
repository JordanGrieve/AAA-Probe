package dev.probe.audit;

import static dev.probe.probes.contrast.FixtureCases.jsonName;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.FixGroup;
import dev.probe.audit.AuditReport.FixGroupKind;
import dev.probe.audit.AuditReport.GroupFix;
import dev.probe.browser.PageLoader;
import dev.probe.colour.Contrast;
import dev.probe.probes.contrast.ContrastProbe;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import java.net.URI;
import java.util.List;
import java.util.Set;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * Runs the contrast audit on pages/fix-groups.html, the first real-site scan rebuilt: failures
 * grouped by ink, one shared colour per group verified in the page, ranked.
 */
class ContrastFixGroupsTest {

    private static AuditReport report;
    private static Resolution resolution;

    @BeforeAll
    static void audit() throws Exception {
        URI page = ContrastFixGroupsTest.class.getResource("/pages/fix-groups.html").toURI();
        ContrastAudit audit = new ContrastAudit(new ContrastProbe(FixtureCases.JSON));

        new PageLoader().withPage(page, p -> {
            report = audit.run(p, page);
            resolution = FixtureCases.resolve(p, report.failed().stream().map(ContrastFinding::selector).toList());
            return null;
        });
    }

    @TestFactory
    Stream<DynamicTest> eachCaseIsInItsGroup() {
        List<Case> cases = resolution.cases();
        return IntStream.range(0, cases.size()).mapToObj(i -> DynamicTest.dynamicTest(cases.get(i).name(), () -> {
            String expected = cases.get(i).expectOnly(Set.of("group")).get("group");
            List<String> selectors = resolution.selectorsFor(i);
            assertThat(selectors).as("failed entries for this case").hasSize(1);
            List<String> groupsHoldingIt = report.fixGroups().stream()
                    .filter(g -> g.selectors().contains(selectors.getFirst()))
                    .map(FixGroup::id)
                    .toList();
            assertThat(groupsHoldingIt).isEqualTo(List.of(expected));
        }));
    }

    /** Most failures first within a level, and AA before AAA: no score behind the order. */
    @Test
    void groupsAreRankedByLevelThenByHowManyFailuresTheyClear() {
        assertThat(report.fixGroups()).extracting(FixGroup::id).containsExactly(
                "contrast-777777-aa", "contrast-9397ab-aaa", "contrast-9184d9-aaa", "contrast-8a8fa5-aaa");
        assertThat(report.fixGroups()).extracting(FixGroup::count).containsExactly(2, 8, 3, 2);
        assertThat(report.fixGroups()).allSatisfy(g -> assertThat(g.kind()).isEqualTo(FixGroupKind.CONTRAST));
    }

    /** The real site: one lighter grey clears every grey failure, one lighter accent every accent one. */
    @Test
    void oneVerifiedColourClearsEachRealSiteGroup() {
        checkShared(group("contrast-9397ab-aaa"), "#9397ab", List.of("#151825", "#161826", "#232532"), "#abb0c4");
        checkShared(group("contrast-9184d9-aaa"), "#9184d9", List.of("#151825", "#161826"), "#a599ef");
    }

    private static void checkShared(FixGroup group, String ink, List<String> grounds, String colour) {
        assertThat(group.level()).isEqualTo("AAA");
        assertThat(group.criteria()).containsExactly("1.4.6");
        assertThat(group.contrast().ink()).isEqualTo(ink);
        assertThat(group.contrast().grounds()).isEqualTo(grounds);
        assertThat(group.contrast().unavailableFixes()).isEmpty();
        assertThat(group.contrast().fixes()).extracting(GroupFix::level, GroupFix::colour).containsExactly(
                tuple("AAA", colour));
        GroupFix fix = group.contrast().fixes().getFirst();
        assertThat(fix.measuredWorstRatio()).as("lowest ratio measured again in the page").isGreaterThanOrEqualTo(7);
        assertThat(grounds).allSatisfy(ground -> assertThat(ratio(colour, ground)).as("%s on %s", colour, ground)
                .isGreaterThanOrEqualTo(7));
    }

    /** Grounds on both sides of the ink: no one colour works, and the group says so. */
    @Test
    void aGreyOnADarkAndALightGroundHasNoSingleFix() {
        FixGroup group = group("contrast-777777-aa");

        assertThat(group.level()).isEqualTo("AA");
        assertThat(group.criteria()).containsExactly("1.4.3", "1.4.6");
        assertThat(group.contrast().grounds()).containsExactly("#333333", "#bbbbbb");
        assertThat(group.contrast().fixes()).isEmpty();
        assertThat(group.contrast().unavailableFixes())
                .extracting(u -> u.level() + ":" + jsonName(u.reason()))
                .containsExactly("AA:no-single-colour", "AAA:no-single-colour");
        // Each element keeps its own verified fixes.
        assertThat(members(group)).allSatisfy(f -> assertThat(f.fixes()).hasSize(2));
    }

    /** A shared colour that one member does not take is not shown, even though the others reach it. */
    @Test
    void aSharedColourThatDoesNotHoldUpInThePageIsNotShown() {
        FixGroup group = group("contrast-8a8fa5-aaa");

        assertThat(group.contrast().fixes()).isEmpty();
        assertThat(group.contrast().unavailableFixes())
                .extracting(u -> u.level() + ":" + jsonName(u.reason()))
                .containsExactly("AAA:failed-verification");
    }

    /** Every failure is in exactly one group, and a group's indexes point at its own members. */
    @Test
    void groupsHoldEveryFailureOnceAndPointAtIt() {
        assertThat(report.fixGroups().stream().flatMap(g -> g.findings().stream()).sorted().toList())
                .isEqualTo(IntStream.range(0, report.failed().size()).boxed().toList());
        assertThat(report.fixGroups()).allSatisfy(g -> {
            assertThat(g.count()).isEqualTo(g.findings().size());
            assertThat(members(g)).extracting(ContrastFinding::selector).isEqualTo(g.selectors());
            assertThat(members(g)).allSatisfy(f -> assertThat(f.ink()).isEqualTo(g.contrast().ink()));
            assertThat(g.axeRule()).isNull();
        });
    }

    private static FixGroup group(String id) {
        return report.fixGroups().stream()
                .filter(g -> g.id().equals(id))
                .findFirst()
                .orElseThrow(() -> new AssertionError("no fix group " + id));
    }

    private static List<ContrastFinding> members(FixGroup group) {
        return group.findings().stream().map(i -> report.failed().get(i)).toList();
    }

    private static double ratio(String hexA, String hexB) {
        return Contrast.ratio(Contrast.luminance(Integer.parseInt(hexA.substring(1), 16)),
                Contrast.luminance(Integer.parseInt(hexB.substring(1), 16)));
    }
}
