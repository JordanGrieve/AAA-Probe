package dev.probe.audit;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.probe.browser.PageSettler;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.Exemption;
import dev.probe.probes.contrast.InkReport.Limitation;
import dev.probe.probes.contrast.SkipReason;
import java.time.Instant;
import java.util.List;
import java.util.Map;

/**
 * The result of one audit, as the CLI prints it (JSON). Findings fall into the three states
 * the brief defines, plus exempt text that WCAG does not require to meet the ratio:
 * <ul>
 *   <li>failed: measured, and the measurement misses a level; comes with computed fixes</li>
 *   <li>needsHuman: measured, but a person must judge (gradient or image ground, opacity groups)</li>
 *   <li>notTested: not measured, each with its reason</li>
 * </ul>
 * Ratios are unrounded. Anything displaying them must round down, never up.
 *
 * <p>The top-level lists are Probe's contrast probe. {@code axe} holds the other WCAG rules,
 * checked by axe-core, in the same two states (failed, needs a human); it is null when axe did
 * not run.
 *
 * <p>{@code schema/report.schema.json} at the repository root describes this JSON exactly, and
 * {@code ReportSchemaTest} checks real reports against it. Change both together.
 *
 * <p>{@code fixGroups} is "what to fix first": the failures above, grouped so that one change
 * clears each group, ranked. It adds no findings; every member is also in {@code failed} or
 * {@code axe.failed}.
 *
 * <p>{@code evidence} names the screenshot written next to the report ({@code --screenshot}),
 * and each contrast and axe finding then carries its element's {@code box} on that image. Both
 * are null when no screenshot was asked for.
 *
 * @param schemaVersion the version of the report's shape, {@link #SCHEMA_VERSION}. A change that
 *     would break a reader (a field renamed, removed or retyped) raises it, so a reader built for
 *     an older shape can say so instead of showing something wrong
 */
public record AuditReport(
        int schemaVersion,
        String notice,
        Tool tool,
        Target target,
        Conditions conditions,
        Summary summary,
        List<ContrastFinding> failed,
        List<HumanReview> needsHuman,
        List<ContrastFinding> exempt,
        List<NotTested> notTested,
        List<Limitation> limitations,
        Axe axe,
        List<FixGroup> fixGroups,
        Evidence evidence) {

    /** The report shape this engine writes. Must equal {@code schemaVersion} in the schema file. */
    public static final int SCHEMA_VERSION = 1;

    /** The same report with axe-core's results added. */
    public AuditReport withAxe(Axe axeResults) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axeResults, fixGroups, evidence);
    }

    /** The same report with these fix groups in place of its own. */
    public AuditReport withFixGroups(List<FixGroup> groups) {
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary, failed, needsHuman, exempt, notTested,
                limitations, axe, groups, evidence);
    }

    /**
     * The same report naming its screenshot, with each finding's box on it.
     *
     * @param boxes by selector; a selector missing from the map, or mapped to null, gets no box
     */
    public AuditReport withEvidence(Evidence screenshot, Map<String, Box> boxes) {
        Axe boxedAxe = axe == null ? null : new Axe(axe.version(), axe.rulesRun(), axe.framesNotChecked(),
                axe.failed().stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                axe.needsHuman().stream().map(f -> f.withBox(boxes.get(f.selector()))).toList());
        return new AuditReport(schemaVersion, notice, tool, target, conditions, summary,
                failed.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                needsHuman.stream().map(h -> h.withBox(boxes.get(h.selector()))).toList(),
                exempt.stream().map(f -> f.withBox(boxes.get(f.selector()))).toList(),
                notTested, limitations, boxedAxe, fixGroups, screenshot);
    }

    /**
     * The screenshot taken after measuring, saved next to the report. One image for every
     * finding: a viewer draws each finding's {@link Box} on it and crops around it.
     *
     * @param file the image's file name only, no folder, so the report still finds it after the
     *     two are moved together
     * @param width image width in CSS pixels (one image pixel per CSS pixel)
     * @param height image height in CSS pixels
     * @param clipped true when the page was taller than the cap (about 15,000px) and only its
     *     top was saved; findings below the cut have no box
     */
    public record Evidence(String file, int width, int height, boolean clipped) {}

    /**
     * Where a finding's element sits on the evidence screenshot: its border box in CSS pixels
     * from the top-left of the page, scrolled to the top. Null when there is no screenshot, or
     * the element can't be drawn on it (inside a frame or shadow root, zero size, gone, or below
     * a clipped screenshot).
     */
    public record Box(double x, double y, double width, double height) {}

    /** The same report, stating that the page was settled before it was measured, and how. */
    public AuditReport withSettled(PageSettler.Settled settled) {
        Conditions c = conditions;
        Conditions settledConditions = new Conditions(c.browser(), c.viewportWidth(), c.viewportHeight(),
                c.colorScheme(), c.colorSchemeTookEffect(), settled.waitedFor(), c.screenshots(),
                new Settled(settled.scrollSteps(), settled.reachedBottom(), settled.animationsStillRunning(),
                        settled.endlessAnimationsPaused()));
        return new AuditReport(schemaVersion, notice, tool, target, settledConditions, summary, failed, needsHuman, exempt,
                notTested, limitations, axe, fixGroups, evidence);
    }

    /**
     * Failures that one change clears together. Ranked: level A before AA before AAA, then by
     * how many failures the change clears (most first), then contrast before axe rules, then
     * the order the first member appears in its list. There is no score.
     *
     * <p>Contrast groups are failing text with the same ink (exact colour and alpha) that misses
     * the same lowest level. Text that misses AA is in an AA group, whose colours meet AA and
     * AAA; text that misses only AAA is in an AAA group. So one ink can have two groups.
     * Needs-a-human and exempt text is never grouped.
     *
     * @param id stable within a report and across scans of the same page: kind, then the ink
     *     (contrast) or rule (axe), then the level, e.g. {@code contrast-9397ab-aaa},
     *     {@code axe-rule-image-alt}
     * @param level the lowest WCAG level every member misses: "A", "AA" or "AAA" (null only for
     *     an axe rule that carries no level tag)
     * @param criteria the WCAG success criteria the members miss
     * @param count how many failures the group holds (and a working shared change clears)
     * @param selectors each member's selector, in list order
     * @param findings each member's index in {@code failed} (contrast) or {@code axe.failed} (axe-rule)
     * @param contrast the shared colour and the grounds it was checked on; null for axe-rule groups
     * @param axeRule the rule, as axe describes it; null for contrast groups
     */
    public record FixGroup(String id, FixGroupKind kind, String level, List<String> criteria, int count,
            List<String> selectors, List<Integer> findings, ContrastGroup contrast, AxeRuleGroup axeRule) {}

    public enum FixGroupKind {
        @JsonProperty("contrast") CONTRAST,
        @JsonProperty("axe-rule") AXE_RULE
    }

    /**
     * @param ink the colour every member is painted in now, as in {@link ContrastFinding#ink()}
     * @param grounds the distinct worst grounds behind the members, in list order
     * @param fixes one colour per level that meets it against every member at once, applied to
     *     all of them together and measured again in the page. An AA group has an AA and an AAA
     *     colour; an AAA group only an AAA colour
     * @param unavailableFixes levels with no shared colour, and why. Each member's own fix in
     *     {@code failed} still applies
     */
    public record ContrastGroup(String ink, List<String> grounds, List<GroupFix> fixes,
            List<GroupUnavailableFix> unavailableFixes) {}

    /**
     * @param level "AA" or "AAA"
     * @param colour the one colour to use in place of the ink, #rrggbb
     * @param measuredWorstRatio the lowest ratio measured across the members with the colour
     *     applied to all of them; each member reached its own required ratio
     */
    public record GroupFix(String level, String colour, double measuredWorstRatio) {}

    public record GroupUnavailableFix(String level, GroupUnavailableReason reason) {}

    public enum GroupUnavailableReason {
        /** At least one member can't reach the level with any text colour at its opacity. */
        @JsonProperty("unreachable-by-colour") UNREACHABLE_BY_COLOUR,
        /**
         * Each member has a colour, but no one colour meets every ground: typically grounds on
         * both sides of the ink, some lighter and some darker.
         */
        @JsonProperty("no-single-colour") NO_SINGLE_COLOUR,
        /** The shared colour did not reach the level on every member when measured in the page. */
        @JsonProperty("failed-verification") FAILED_VERIFICATION
    }

    /**
     * One axe rule. No fix is computed: axe describes the problem, and its description is
     * guidance, not a computed fix.
     *
     * @param description axe's one-line description of the rule
     * @param helpUrl axe's page about the rule
     */
    public record AxeRuleGroup(String rule, String description, String helpUrl) {}

    /**
     * What axe-core found, one entry per element per rule.
     *
     * @param version the axe-core version, recorded per audit (HANDOFF §8): results can change
     *     between versions
     * @param rulesRun how many rules ran, whatever their outcome
     * @param framesNotChecked frames axe could not reach, so their content was not checked
     * @param failed elements that fail a rule (axe "violations")
     * @param needsHuman elements axe could not decide (axe "incomplete")
     */
    public record Axe(String version, int rulesRun, int framesNotChecked, List<RuleFinding> failed,
            List<RuleFinding> needsHuman) {}

    /**
     * One element and one axe rule. There is no computed fix: axe describes the problem, and
     * Probe does not yet compute fixes for these rules.
     *
     * @param criteria WCAG success criteria the rule checks, such as 1.1.1
     * @param level the WCAG level of the rule: A, AA or AAA
     * @param impact axe's own severity: minor, moderate, serious or critical (may be null)
     * @param description axe's one-line description of the rule
     * @param helpUrl axe's page about the rule
     * @param html the start of the element's markup, for reading only
     * @param messages what axe found, in its own words, one line per check
     * @param box where the element sits on the evidence screenshot; null without one, or for an
     *     element inside a frame or shadow root
     */
    public record RuleFinding(String probe, String rule, List<String> criteria, String level, String impact,
            String description, String helpUrl, String selector, String html, List<String> messages, Box box) {

        public RuleFinding withBox(Box newBox) {
            return new RuleFinding(probe, rule, criteria, level, impact, description, helpUrl, selector, html, messages,
                    newBox);
        }
    }

    public record Tool(String name, String version) {}

    public record Target(String requestedUrl, String finalUrl, String title, Instant scannedAt) {}

    /**
     * What the measurement depended on. The report states these so results can be reproduced.
     *
     * @param colorScheme the scheme requested before first paint: "light" or "dark"
     * @param colorSchemeTookEffect whether the page itself saw that scheme, read back with
     *     {@code matchMedia('(prefers-color-scheme: ...)')} after it loaded
     * @param waitedFor what happened between loading the page and measuring it, in words
     * @param settled what settling the page did (scrolling, animations); null when the page
     *     was measured straight after loading
     */
    public record Conditions(
            String browser,
            int viewportWidth,
            int viewportHeight,
            String colorScheme,
            boolean colorSchemeTookEffect,
            String waitedFor,
            int screenshots,
            Settled settled) {}

    /**
     * What settling the page did before it was measured. A copy of the browser package's record,
     * so code that reads reports (the summary) needs nothing from the browser package.
     *
     * @param scrollSteps screens scrolled down before returning to the top
     * @param reachedBottom false when the step limit stopped the scroll first, so reveals
     *     further down may not have run
     * @param animationsStillRunning animations and transitions with an end that had not
     *     finished when the wait ran out; text they move or fade may be measured part-way
     * @param endlessAnimationsPaused animations that never end, paused where they were
     */
    public record Settled(
            int scrollSteps, boolean reachedBottom, int animationsStillRunning, int endlessAnimationsPaused) {}

    /** @param measuredWithoutFailure text measured with nothing to report against AA or AAA */
    public record Summary(int failed, int needsHuman, int exempt, int notTested, int measuredWithoutFailure) {}

    /**
     * @param criteria the WCAG success criteria missed: 1.4.3 (AA) and/or 1.4.6 (AAA)
     * @param ink the text colour as painted, #rrggbb or #rrggbbaa when translucent
     * @param ground the worst ground pixel behind the text
     * @param ratio ink against that ground
     * @param fixes colours that meet each missed level, re-measured in the page
     * @param unavailableFixes levels with no fix shown, and why
     * @param box where the element sits on the evidence screenshot; null without one
     */
    public record ContrastFinding(
            String probe,
            List<String> criteria,
            String selector,
            String text,
            double fontSizePx,
            int fontWeight,
            boolean largeText,
            String ink,
            String ground,
            double ratio,
            double requiredAa,
            double requiredAaa,
            Exemption exemption,
            List<Fix> fixes,
            List<UnavailableFix> unavailableFixes,
            Box box) {

        public ContrastFinding withBox(Box newBox) {
            return new ContrastFinding(probe, criteria, selector, text, fontSizePx, fontWeight, largeText, ink, ground,
                    ratio, requiredAa, requiredAaa, exemption, fixes, unavailableFixes, newBox);
        }
    }

    /**
     * @param level "AA" or "AAA"
     * @param css the declaration to copy, e.g. {@code color: #767676;}. It was verified applied
     *     directly to this element, ahead of every stylesheet rule, so it shows the colour works
     *     there; which rule in the site's own CSS should carry it is the author's call. A full
     *     rule using the generated selector is deliberately not offered: that selector can be
     *     weaker than the site's rules, and the rule would then not be what was verified.
     * @param measuredRatio the ratio measured again in the page with the fix applied
     */
    public record Fix(String level, String colour, String property, String css, double measuredRatio) {}

    public record UnavailableFix(String level, UnavailableReason reason) {}

    public enum UnavailableReason {
        /**
         * No text colour reaches the ratio against this ground at this opacity (for example white
         * on #cc0000 can never reach 7:1, and black only reaches 3.6:1). The ground or the
         * opacity has to change, not just the text colour.
         */
        @JsonProperty("unreachable-by-colour") UNREACHABLE_BY_COLOUR,
        /** The computed colour did not reach the ratio when measured in the page, so it is not shown. */
        @JsonProperty("failed-verification") FAILED_VERIFICATION
    }

    /** @param box where the element sits on the evidence screenshot; null without one */
    public record HumanReview(
            String probe,
            Caution reason,
            String selector,
            String text,
            String ink,
            String worstGround,
            double worstRatio,
            double bestRatio,
            double requiredAa,
            double requiredAaa,
            Box box) {

        public HumanReview withBox(Box newBox) {
            return new HumanReview(probe, reason, selector, text, ink, worstGround, worstRatio, bestRatio, requiredAa,
                    requiredAaa, newBox);
        }
    }

    public record NotTested(String probe, String selector, String text, SkipReason reason) {}
}
