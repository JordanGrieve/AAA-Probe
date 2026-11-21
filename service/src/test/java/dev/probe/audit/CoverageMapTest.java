package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.CheckedBy;
import dev.probe.audit.AuditReport.Coverage;
import dev.probe.audit.AuditReport.CoverageStatus;
import dev.probe.audit.AuditReport.CriterionCoverage;
import dev.probe.summary.Reports;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The WCAG coverage map in {@code content/wcag.json}, and the coverage section it gives a
 * report. The list below is WCAG 2.2's own, typed from the W3C recommendation independently of
 * the file, so a criterion left out of the file, or given the wrong level, fails here.
 */
class CoverageMapTest {

    /** Every WCAG 2.2 success criterion and its level, in order. 4.1.1 is obsolete but still numbered. */
    private static final List<String> WCAG_22 = List.of(
            "1.1.1 A",
            "1.2.1 A", "1.2.2 A", "1.2.3 A", "1.2.4 AA", "1.2.5 AA", "1.2.6 AAA", "1.2.7 AAA", "1.2.8 AAA", "1.2.9 AAA",
            "1.3.1 A", "1.3.2 A", "1.3.3 A", "1.3.4 AA", "1.3.5 AA", "1.3.6 AAA",
            "1.4.1 A", "1.4.2 A", "1.4.3 AA", "1.4.4 AA", "1.4.5 AA", "1.4.6 AAA", "1.4.7 AAA", "1.4.8 AAA", "1.4.9 AAA",
            "1.4.10 AA", "1.4.11 AA", "1.4.12 AA", "1.4.13 AA",
            "2.1.1 A", "2.1.2 A", "2.1.3 AAA", "2.1.4 A",
            "2.2.1 A", "2.2.2 A", "2.2.3 AAA", "2.2.4 AAA", "2.2.5 AAA", "2.2.6 AAA",
            "2.3.1 A", "2.3.2 AAA", "2.3.3 AAA",
            "2.4.1 A", "2.4.2 A", "2.4.3 A", "2.4.4 A", "2.4.5 AA", "2.4.6 AA", "2.4.7 AA", "2.4.8 AAA", "2.4.9 AAA",
            "2.4.10 AAA", "2.4.11 AA", "2.4.12 AAA", "2.4.13 AAA",
            "2.5.1 A", "2.5.2 A", "2.5.3 A", "2.5.4 A", "2.5.5 AAA", "2.5.6 AAA", "2.5.7 AA", "2.5.8 AA",
            "3.1.1 A", "3.1.2 AA", "3.1.3 AAA", "3.1.4 AAA", "3.1.5 AAA", "3.1.6 AAA",
            "3.2.1 A", "3.2.2 A", "3.2.3 AA", "3.2.4 AA", "3.2.5 AAA", "3.2.6 A",
            "3.3.1 A", "3.3.2 A", "3.3.3 AA", "3.3.4 AA", "3.3.5 AAA", "3.3.6 AAA", "3.3.7 A", "3.3.8 AA", "3.3.9 AAA",
            "4.1.1 A", "4.1.2 A", "4.1.3 AA");

    private static List<String> rulesFor(String criterion) {
        return RuleContent.entries().stream()
                .filter(e -> e.criteria().contains(criterion))
                .map(RuleContent.Entry::id)
                .toList();
    }

    @Test
    void listsEveryWcag22CriterionOnceInOrder() {
        assertThat(WCAG_22).hasSize(87);
        assertThat(CoverageMap.criteria()).extracting(c -> c.criterion() + " " + c.level())
                .containsExactlyElementsOf(WCAG_22);
    }

    @Test
    void onlyParsingIsObsolete() {
        assertThat(CoverageMap.criteria()).filteredOn(c -> c.status() == CoverageStatus.OBSOLETE)
                .extracting(CoverageMap.Criterion::criterion).containsExactly("4.1.1");
    }

    /** A criterion said to be checked, even partly, must have a rule that checks it. */
    @Test
    void aCriterionMarkedCheckedHasARule() {
        for (CoverageMap.Criterion c : CoverageMap.criteria()) {
            if (c.status() == CoverageStatus.CHECKED || c.status() == CoverageStatus.PARTLY_CHECKED) {
                assertThat(rulesFor(c.criterion())).as("rules for %s, marked %s", c.criterion(), c.status()).isNotEmpty();
            }
        }
    }

    /** And the other way round: a criterion a rule checks is not marked as having no check. */
    @Test
    void aCriterionWithARuleIsNotMarkedNotChecked() {
        for (CoverageMap.Criterion c : CoverageMap.criteria()) {
            if (!rulesFor(c.criterion()).isEmpty()) {
                assertThat(c.status()).as("%s, checked by %s", c.criterion(), rulesFor(c.criterion()))
                        .isIn(CoverageStatus.CHECKED, CoverageStatus.PARTLY_CHECKED);
            }
        }
    }

    /**
     * Cautious on purpose: only text contrast, which Probe measures from pixels on every piece of
     * visible text, counts as checked. Anything else axe finds is only part of its criterion.
     */
    @Test
    void veryFewCriteriaAreMarkedChecked() {
        assertThat(CoverageMap.criteria()).filteredOn(c -> c.status() == CoverageStatus.CHECKED)
                .extracting(CoverageMap.Criterion::criterion).containsExactly("1.4.3", "1.4.6");
    }

    @Test
    void everyCriterionHasANameAndANote() {
        assertThat(CoverageMap.criteria()).allSatisfy(c -> {
            assertThat(c.name()).as(c.criterion()).isNotBlank();
            assertThat(c.note()).as(c.criterion()).isNotBlank().endsWith(".");
            assertThat(c.status()).as(c.criterion()).isNotNull();
        });
    }

    /**
     * A report's coverage: rules that ran, and findings against each criterion. Contrast found
     * #777 on white (1.4.3 and 1.4.6) and text over a gradient for a person (both levels missed
     * at the worst pixel); axe ran only image-alt, which failed one image.
     */
    @Test
    void aReportsCoverageNamesTheRulesThatRanAndCountsFindings() {
        AuditReport report = Reports.withAxe(
                Reports.report("https://example.com/", List.of(Reports.grey777()), List.of(Reports.overGradient()), List.of()),
                List.of(Reports.rule("image-alt", "1.1.1", "A", "img", null, List.of())), List.of());
        Coverage coverage = report.coverage();

        assertThat(coverage.levels()).containsExactly("A", "AA", "AAA");
        assertThat(coverage.criteria()).hasSize(87);
        assertThat(criterion(coverage, "1.4.3")).isEqualTo(new CriterionCoverage("1.4.3", "Contrast (Minimum)", "AA",
                CoverageStatus.CHECKED, criterion(coverage, "1.4.3").note(),
                List.of(new CheckedBy("contrast", "text-contrast")), 1, 1));
        assertThat(criterion(coverage, "1.1.1").status()).isEqualTo(CoverageStatus.PARTLY_CHECKED);
        assertThat(criterion(coverage, "1.1.1").rules()).containsExactly(new CheckedBy("axe", "image-alt"));
        assertThat(criterion(coverage, "1.1.1").failed()).isEqualTo(1);
        assertThat(criterion(coverage, "2.1.2").status()).isEqualTo(CoverageStatus.NOT_CHECKED);
        assertThat(criterion(coverage, "4.1.1").status()).isEqualTo(CoverageStatus.OBSOLETE);
    }

    /**
     * The map says 2.4.2 (page titled) is partly checked by axe's document-title, but when that
     * rule did not run, the report must not say so.
     */
    @Test
    void aCriterionWhoseRulesDidNotRunIsNotChecked() {
        AuditReport contrastOnly = Reports.report("https://example.com/", List.of(), List.of(), List.of());

        CriterionCoverage titled = criterion(contrastOnly.coverage(), "2.4.2");
        assertThat(titled.status()).isEqualTo(CoverageStatus.NOT_CHECKED);
        assertThat(titled.rules()).isEmpty();
        assertThat(criterion(contrastOnly.coverage(), "1.4.6").status()).isEqualTo(CoverageStatus.CHECKED);
    }

    private static CriterionCoverage criterion(Coverage coverage, String number) {
        return coverage.criteria().stream().filter(c -> c.criterion().equals(number)).findFirst().orElseThrow();
    }
}
