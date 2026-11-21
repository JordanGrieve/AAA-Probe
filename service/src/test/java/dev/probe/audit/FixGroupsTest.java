package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.AxeRuleGroup;
import dev.probe.audit.AuditReport.ContrastGroup;
import dev.probe.audit.AuditReport.FixGroup;
import dev.probe.audit.AuditReport.FixGroupKind;
import dev.probe.audit.AuditReport.RuleFinding;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;

class FixGroupsTest {

    private static RuleFinding axe(String rule, String criterion, String level, String selector) {
        return new RuleFinding("axe", rule, List.of(criterion), level, "serious", "Rule " + rule,
                "https://dequeuniversity.com/rules/axe/4.14/" + rule, selector, "<x>", List.of("m"), null,
                RuleContent.about(rule));
    }

    /** axe reports one finding per element; the group is the rule, with every element that fails it. */
    @Test
    void axeFailuresAreGroupedByRule() {
        List<RuleFinding> failed = List.of(
                axe("image-alt", "1.1.1", "A", "img.a"),
                axe("label", "4.1.2", "A", "input"),
                axe("image-alt", "1.1.1", "A", "img.b"));

        List<FixGroup> groups = FixGroups.ofAxe(failed);

        assertThat(groups).extracting(FixGroup::id).containsExactly("axe-rule-image-alt", "axe-rule-label");
        FixGroup images = groups.getFirst();
        assertThat(images.kind()).isEqualTo(FixGroupKind.AXE_RULE);
        assertThat(images.level()).isEqualTo("A");
        assertThat(images.criteria()).containsExactly("1.1.1");
        assertThat(images.count()).isEqualTo(2);
        assertThat(images.selectors()).containsExactly("img.a", "img.b");
        assertThat(images.findings()).containsExactly(0, 2);
        assertThat(images.contrast()).as("no computed fix for an axe rule").isNull();
        assertThat(images.axeRule()).isEqualTo(new AxeRuleGroup("image-alt", "Rule image-alt",
                "https://dequeuniversity.com/rules/axe/4.14/image-alt"));
    }

    private static FixGroup group(String id, FixGroupKind kind, String level, int count, int firstFinding) {
        List<Integer> findings = IntStream.range(firstFinding, firstFinding + count).boxed().toList();
        ContrastGroup contrast = kind == FixGroupKind.CONTRAST ? new ContrastGroup("#777777", List.of(), List.of(), List.of()) : null;
        AxeRuleGroup rule = kind == FixGroupKind.AXE_RULE ? new AxeRuleGroup(id, "", "") : null;
        return new FixGroup(id, kind, level, List.of(), count, List.of(), findings, contrast, rule, null);
    }

    /** Level A before AA before AAA, then most failures cleared, then contrast before axe, then list order. */
    @Test
    void groupsAreRankedByLevelThenCountThenKindThenOrder() {
        List<FixGroup> contrast = List.of(
                group("c-aaa-big", FixGroupKind.CONTRAST, "AAA", 15, 0),
                group("c-aa-small", FixGroupKind.CONTRAST, "AA", 1, 15),
                group("c-aa-later", FixGroupKind.CONTRAST, "AA", 2, 18),
                group("c-aa-first", FixGroupKind.CONTRAST, "AA", 2, 16));
        List<FixGroup> axe = List.of(
                group("a-aa", FixGroupKind.AXE_RULE, "AA", 2, 0),
                group("a-a", FixGroupKind.AXE_RULE, "A", 1, 2),
                group("a-none", FixGroupKind.AXE_RULE, null, 9, 3),
                group("a-aaa", FixGroupKind.AXE_RULE, "AAA", 15, 12));

        assertThat(FixGroups.ranked(contrast, axe)).extracting(FixGroup::id).containsExactly(
                "a-a", "c-aa-first", "c-aa-later", "a-aa", "c-aa-small", "c-aaa-big", "a-aaa", "a-none");
    }

    @Test
    void contrastIdsNameTheInkAndLevel() {
        assertThat(FixGroups.contrastId("#9397ab", "AAA")).isEqualTo("contrast-9397ab-aaa");
        assertThat(FixGroups.contrastId("#00000033", "AA")).isEqualTo("contrast-00000033-aa");
    }
}
