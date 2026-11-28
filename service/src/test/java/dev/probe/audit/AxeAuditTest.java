package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.probes.axe.AxeResults.AxeNode;
import dev.probe.probes.axe.AxeResults.AxeRule;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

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

    /**
     * axe runs inside the scanned page, which can put its own axe in its place, so a rule's
     * helpUrl is the page's to choose, and the viewer shows it as a link. An https link to Deque's
     * site or W3C's is kept as it is.
     */
    @ParameterizedTest
    @ValueSource(strings = {
        "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI",
        "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html",
        "https://w3.org/WAI/WCAG22/Understanding/",
        "https://DequeUniversity.com/rules/axe/4.14/image-alt",
    })
    void keepsAHelpLinkToDequeOrW3c(String helpUrl) {
        assertThat(helpUrlOf(helpUrl)).isEqualTo(helpUrl);
    }

    /** Any other link becomes the rule's own page on Deque's site, for the axe Probe ships. */
    @ParameterizedTest
    @ValueSource(strings = {
        "javascript:alert(document.domain)",
        "http://dequeuniversity.com/rules/axe/4.14/image-alt",
        "https://evil.example/rules/axe/4.14/image-alt",
        "https://dequeuniversity.com.evil.example/rules/axe/4.14/image-alt",
        "https://www.w3.org.evil.example/",
        "https://someone@dequeuniversity.com/rules/axe/4.14/image-alt",
        "https://dequeuniversity.com:8443/rules/axe/4.14/image-alt",
        "//dequeuniversity.com/rules/axe/4.14/image-alt",
        "data:text/html,<script>alert(1)</script>",
        "not a link at all",
        "",
    })
    void replacesAnyOtherHelpLinkWithTheRulesPageOnDequesSite(String helpUrl) {
        assertThat(helpUrlOf(helpUrl)).isEqualTo("https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI");
    }

    @Test
    void aMissingHelpLinkBecomesTheRulesPageOnDequesSite() {
        assertThat(helpUrlOf(null)).isEqualTo("https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI");
    }

    private static String helpUrlOf(String helpUrl) {
        AxeRule rule = new AxeRule("image-alt", "critical", List.of("wcag2a", "wcag111"), "Images must have alternative text",
                helpUrl, List.of(new AxeNode("img", "<img>", null, List.of())));
        return AxeAudit.findings(List.of(rule)).getFirst().helpUrl();
    }
}
