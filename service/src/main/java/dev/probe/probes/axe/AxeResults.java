package dev.probe.probes.axe;

import java.util.List;

/**
 * What one axe-core run found, as probes/axe.js returns it.
 *
 * @param version the axe-core version that ran (must equal {@link AxeProbe#AXE_VERSION})
 * @param rulesRun how many rules ran, whatever their outcome
 * @param ran every rule that ran, whatever its outcome, with its tags
 * @param violations rules that failed, each with the elements that failed it
 * @param incomplete rules axe could not decide on these elements; a person must judge
 * @param framesNotChecked frames axe could not be installed in, so their content was not checked
 */
public record AxeResults(
        String version,
        int rulesRun,
        List<RanRule> ran,
        List<AxeRule> violations,
        List<AxeRule> incomplete,
        int framesNotChecked) {

    /**
     * A rule that ran, whatever its outcome.
     *
     * @param tags axe's tags, including the WCAG criteria and level, such as wcag111 and wcag2a
     */
    public record RanRule(String id, List<String> tags) {}

    /**
     * One axe rule's result.
     *
     * @param impact axe's own severity: minor, moderate, serious or critical (may be null)
     * @param tags axe's tags, including the WCAG criteria and level, such as wcag111 and wcag2a
     * @param help axe's one-line description of the rule
     */
    public record AxeRule(String id, String impact, List<String> tags, String help, String helpUrl, List<AxeNode> nodes) {}

    /**
     * One element a rule failed or could not decide.
     *
     * @param selector where it is; frames and shadow roots are joined with {@code >>>}
     * @param html the start of the element's markup, for reading only
     * @param messages axe's explanation, one line per check
     */
    public record AxeNode(String selector, String html, String impact, List<String> messages) {}

    /** The same results with the count of frames axe could not reach. */
    AxeResults withFramesNotChecked(int count) {
        return new AxeResults(version, rulesRun, ran, violations, incomplete, count);
    }
}
