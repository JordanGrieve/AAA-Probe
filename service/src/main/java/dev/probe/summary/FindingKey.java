package dev.probe.summary;

import dev.probe.audit.AuditReport.About;
import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.RuleFinding;

/**
 * A finding's name in {@code probe-decisions.json}: the same key and fingerprint the report
 * viewer computes in {@code web/src/lib/finding-key.ts}, so a decision recorded there is found
 * here. {@code schema/decision-key-vectors.json} holds both sides to the same answers
 * ({@code FindingKeyTest} here, {@code decisions.test.ts} in the viewer).
 *
 * <ul>
 *   <li>key: {@code <rule>|<selector>}, the rule being the finding's {@code about.rule}</li>
 *   <li>fingerprint: what the finding saw. An axe-core finding's markup; for contrast,
 *       {@code <text>|<ink>|<ground>} (the worst ground for a needs-a-human item)</li>
 * </ul>
 */
public final class FindingKey {

    public static final String SEPARATOR = "|";
    /**
     * The contrast rule's id, for a report written before findings carried {@code about}. The
     * same value as {@code RuleContent.CONTRAST_RULE}, which summary may not import
     * ({@code FindingKeyTest} checks they agree).
     */
    static final String CONTRAST_RULE = "text-contrast";

    private FindingKey() {}

    public static String key(ContrastFinding finding) {
        return rule(finding.about(), CONTRAST_RULE) + SEPARATOR + finding.selector();
    }

    public static String key(HumanReview finding) {
        return rule(finding.about(), CONTRAST_RULE) + SEPARATOR + finding.selector();
    }

    public static String key(RuleFinding finding) {
        return rule(finding.about(), finding.rule()) + SEPARATOR + finding.selector();
    }

    public static String fingerprint(ContrastFinding finding) {
        return String.join(SEPARATOR, finding.text(), finding.ink(), finding.ground());
    }

    public static String fingerprint(HumanReview finding) {
        return String.join(SEPARATOR, finding.text(), finding.ink(), finding.worstGround());
    }

    public static String fingerprint(RuleFinding finding) {
        return finding.html() == null ? "" : finding.html();
    }

    private static String rule(About about, String fallback) {
        return about == null ? fallback : about.rule();
    }
}
