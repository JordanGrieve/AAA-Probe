package dev.probe.audit;

import dev.probe.audit.AuditReport.RuleGroup;
import dev.probe.audit.AuditReport.FixGroup;
import dev.probe.audit.AuditReport.FixGroupKind;
import dev.probe.audit.AuditReport.RuleFinding;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.stream.Stream;

/**
 * "What to fix first": the parts of fix grouping that need no browser. Groups axe failures, and
 * the keyboard and voice failures, by rule, builds group ids, and ranks groups. Contrast groups are built and verified in
 * {@link ContrastAudit}, because their shared colour has to be measured in the page.
 */
final class FixGroups {

    private static final List<String> LEVEL_ORDER = List.of("A", "AA", "AAA");

    /**
     * Level A before AA before AAA (a group with no level last), then the most failures
     * cleared, then contrast before axe rules before the keyboard and voice rules, then where the
     * first member sits in its list, which for contrast is document order.
     */
    static final Comparator<FixGroup> RANKING = Comparator
            .comparingInt((FixGroup g) -> levelRank(g.level()))
            .thenComparing(Comparator.comparingInt(FixGroup::count).reversed())
            .thenComparingInt(g -> g.kind().ordinal())
            .thenComparingInt(g -> g.findings().getFirst());

    private FixGroups() {}

    /** One group per axe rule, holding every element that fails it. */
    static List<FixGroup> ofAxe(List<RuleFinding> failed) {
        return ofRules(failed, FixGroupKind.AXE_RULE, "axe-rule-");
    }

    /** One group per keyboard or voice rule, holding every element that fails it. */
    static List<FixGroup> ofInteraction(List<RuleFinding> failed) {
        return ofRules(failed, FixGroupKind.INTERACTION_RULE, "interaction-rule-");
    }

    /** One group for the reflow rule, holding every element that fails it. */
    static List<FixGroup> ofReflow(List<RuleFinding> failed) {
        return ofRules(failed, FixGroupKind.REFLOW_RULE, "reflow-rule-");
    }

    private static List<FixGroup> ofRules(List<RuleFinding> failed, FixGroupKind kind, String idPrefix) {
        Map<String, List<Integer>> byRule = new LinkedHashMap<>();
        for (int i = 0; i < failed.size(); i++) {
            byRule.computeIfAbsent(failed.get(i).rule(), rule -> new ArrayList<>()).add(i);
        }
        List<FixGroup> groups = new ArrayList<>();
        byRule.forEach((rule, members) -> {
            RuleFinding first = failed.get(members.getFirst());
            groups.add(new FixGroup(
                    idPrefix + rule,
                    kind,
                    first.level(),
                    first.criteria(),
                    members.size(),
                    members.stream().map(i -> failed.get(i).selector()).toList(),
                    List.copyOf(members),
                    null,
                    new RuleGroup(rule, first.description(), first.helpUrl()),
                    first.about()));
        });
        return groups;
    }

    /** contrast-9397ab-aaa: the ink's hex without the #, then the level. */
    static String contrastId(String inkHex, String level) {
        return "contrast-" + inkHex.substring(1) + "-" + level.toLowerCase(Locale.ROOT);
    }

    /** Both lists merged into one, in ranked order. */
    static List<FixGroup> ranked(List<FixGroup> contrast, List<FixGroup> axe) {
        return ranked(contrast, axe, List.of());
    }

    /** The three lists merged into one, in ranked order. */
    static List<FixGroup> ranked(List<FixGroup> contrast, List<FixGroup> axe, List<FixGroup> interaction) {
        return ranked(contrast, axe, interaction, List.of());
    }

    /** The four lists merged into one, in ranked order. */
    static List<FixGroup> ranked(List<FixGroup> contrast, List<FixGroup> axe, List<FixGroup> interaction,
            List<FixGroup> reflow) {
        return Stream.of(contrast, axe, interaction, reflow).flatMap(List::stream).sorted(RANKING).toList();
    }

    private static int levelRank(String level) {
        // List.of(...).indexOf(null) throws, so an axe rule with no level tag is ranked here.
        int rank = level == null ? -1 : LEVEL_ORDER.indexOf(level);
        return rank < 0 ? LEVEL_ORDER.size() : rank;
    }
}
