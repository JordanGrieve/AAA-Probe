package dev.probe.probes.contrast;

import dev.probe.probes.contrast.InkReport.Limitation;
import dev.probe.probes.contrast.InkReport.Rgba;
import dev.probe.probes.contrast.InkReport.SkippedText;
import java.util.List;

/** Everything the contrast probe found on one page. */
public record ContrastReport(
        Conditions conditions, List<TextContrast> texts, List<SkippedText> skipped, List<Limitation> limitations) {

    /** What the measurement depended on, so the report can state it. */
    public record Conditions(int viewportWidth, int viewportHeight, int screenshots) {}

    /**
     * One measured piece of text.
     *
     * @param worstRatio ink against the worst ground pixel behind the text; the value judged
     * @param bestRatio ink against the best ground pixel; equal to worstRatio on a flat ground
     * @param groundPixels how many ground pixels were sampled
     */
    public record TextContrast(
            String selector,
            String text,
            double fontSizePx,
            int fontWeight,
            boolean largeText,
            double opacity,
            String inkProperty,
            Rgba ink,
            Rgba worstGround,
            double worstRatio,
            double bestRatio,
            int groundPixels,
            Requirement aa,
            Requirement aaa,
            Exemption exemption,
            List<Caution> cautions) {}

    /** A WCAG level's required ratio for this text, and whether the worst ratio reaches it. */
    public record Requirement(double required, boolean met) {

        static Requirement of(double required, double worstRatio) {
            return new Requirement(required, worstRatio >= required);
        }
    }
}
