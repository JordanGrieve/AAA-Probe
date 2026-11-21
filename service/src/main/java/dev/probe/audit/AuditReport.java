package dev.probe.audit;

import com.fasterxml.jackson.annotation.JsonProperty;
import dev.probe.probes.contrast.Caution;
import dev.probe.probes.contrast.Exemption;
import dev.probe.probes.contrast.InkReport.Limitation;
import dev.probe.probes.contrast.SkipReason;
import java.time.Instant;
import java.util.List;

/**
 * The result of one audit, as the CLI prints it (JSON). Findings fall into the three states
 * the brief defines, plus exempt text that WCAG does not require to meet the ratio:
 * <ul>
 *   <li>failed: measured, and the measurement misses a level; comes with computed fixes</li>
 *   <li>needsHuman: measured, but a person must judge (gradient or image ground, opacity groups)</li>
 *   <li>notTested: not measured, each with its reason</li>
 * </ul>
 * Ratios are unrounded. Anything displaying them must round down, never up.
 */
public record AuditReport(
        String notice,
        Tool tool,
        Target target,
        Conditions conditions,
        Summary summary,
        List<ContrastFinding> failed,
        List<HumanReview> needsHuman,
        List<ContrastFinding> exempt,
        List<NotTested> notTested,
        List<Limitation> limitations) {

    public record Tool(String name, String version) {}

    public record Target(String requestedUrl, String finalUrl, String title, Instant scannedAt) {}

    /**
     * What the measurement depended on. The report states these so results can be reproduced.
     *
     * @param colorScheme the scheme requested before first paint: "light" or "dark"
     * @param colorSchemeTookEffect whether the page itself saw that scheme, read back with
     *     {@code matchMedia('(prefers-color-scheme: ...)')} after it loaded
     */
    public record Conditions(
            String browser,
            int viewportWidth,
            int viewportHeight,
            String colorScheme,
            boolean colorSchemeTookEffect,
            String waitedFor,
            int screenshots) {}

    /** @param measuredWithoutFailure text measured with nothing to report against AA or AAA */
    public record Summary(int failed, int needsHuman, int exempt, int notTested, int measuredWithoutFailure) {}

    /**
     * @param criteria the WCAG success criteria missed: 1.4.3 (AA) and/or 1.4.6 (AAA)
     * @param ink the text colour as painted, #rrggbb or #rrggbbaa when translucent
     * @param ground the worst ground pixel behind the text
     * @param ratio ink against that ground
     * @param fixes colours that meet each missed level, re-measured in the page
     * @param unavailableFixes levels with no fix shown, and why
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
            List<UnavailableFix> unavailableFixes) {}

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
            double requiredAaa) {}

    public record NotTested(String probe, String selector, String text, SkipReason reason) {}
}
