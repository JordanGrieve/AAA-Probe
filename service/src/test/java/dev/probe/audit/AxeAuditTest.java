package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.probes.axe.AxeResults.AxeNode;
import dev.probe.probes.axe.AxeResults.AxeRule;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Turning axe-core's raw results into report findings. No browser needed. */
class AxeAuditTest {

    /** Two-digit criteria are the trap: wcag1410 is 1.4.10, never 1.41.0. */
    @ParameterizedTest(name = "{0} -> {1}")
    @CsvSource({
        "wcag111,  1.1.1",
        "wcag1410, 1.4.10",
        "wcag2411, 2.4.11",
        "wcag412,  4.1.2",
    })
    void readsTheCriterionFromAxesTag(String tag, String criterion) {
        assertThat(AxeAudit.criteria(List.of(tag))).containsExactly(criterion);
    }

    @Test
    void levelTagsAreNotCriteria() {
        assertThat(AxeAudit.criteria(List.of("wcag2a", "wcag21aa", "wcag2aaa", "cat.text-alternatives", "section508"))).isEmpty();
    }

    @ParameterizedTest(name = "{0} -> {1}")
    @CsvSource({
        "wcag2a,    A",
        "wcag21a,   A",
        "wcag22aa,  AA",
        "wcag2aa,   AA",
        "wcag2aaa,  AAA",
    })
    void readsTheLevel(String tag, String level) {
        assertThat(AxeAudit.level(List.of("cat.forms", tag, "wcag412"))).isEqualTo(level);
    }

    @Test
    void oneFindingPerElement() {
        AxeRule rule = new AxeRule("image-alt", "critical", List.of("cat.text-alternatives", "wcag2a", "wcag111"),
                "Images must have alternative text", "https://dequeuniversity.com/rules/axe/4.14/image-alt",
                List.of(new AxeNode("img.a", "<img class=\"a\">", null, List.of("Element does not have an alt attribute")),
                        new AxeNode("img.b", "<img class=\"b\">", "serious", List.of())));

        List<RuleFinding> findings = AxeAudit.findings(List.of(rule));

        assertThat(findings).extracting(RuleFinding::selector).containsExactly("img.a", "img.b");
        assertThat(findings.getFirst().criteria()).containsExactly("1.1.1");
        assertThat(findings.getFirst().level()).isEqualTo("A");
        assertThat(findings.getFirst().impact()).as("the rule's impact when the element has none").isEqualTo("critical");
        assertThat(findings.get(1).impact()).as("the element's own impact").isEqualTo("serious");
    }
}
