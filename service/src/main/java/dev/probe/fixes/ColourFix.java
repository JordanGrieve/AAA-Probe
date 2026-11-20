package dev.probe.fixes;

import dev.probe.probes.contrast.ContrastMath;
import dev.probe.probes.contrast.InkReport.Rgba;
import java.util.Optional;

/**
 * Computes the closest text colour that meets a contrast ratio against a given ground pixel.
 *
 * <p>"Closest" means the smallest change in OKLCH lightness, keeping hue and chroma, so the
 * fix still looks like the designer's colour. Both directions are tried (darker and lighter)
 * and the smaller change wins. Each candidate is judged after rounding to 8-bit sRGB, the
 * colour that would actually be written in CSS, so a proposal never misses by rounding.
 *
 * <p>This is arithmetic only. The caller still re-measures the proposal in the real page
 * before showing it, as the brief requires.
 */
public final class ColourFix {

    /**
     * @param rgb the proposed colour, 0xRRGGBB
     * @param ratio its contrast against the ground, by arithmetic
     */
    public record Proposal(int rgb, double ratio) {

        public String hex() {
            return String.format("#%06x", rgb);
        }
    }

    /** Each step halves the interval; 40 steps is far below one 8-bit level. */
    private static final int SEARCH_STEPS = 40;

    private ColourFix() {}

    /**
     * @param inkRgb the current text colour, 0xRRGGBB
     * @param alpha the opacity the new colour will be painted with (the element's effective
     *     opacity; the proposal itself is opaque)
     * @param groundRgb the ground pixel to measure against (the worst one), 0xRRGGBB
     * @param required the ratio to meet, e.g. 4.5
     * @return the proposal, or empty if no colour at this opacity reaches the ratio
     */
    public static Optional<Proposal> closestMeeting(int inkRgb, double alpha, int groundRgb, double required) {
        Oklch ink = Oklch.fromRgb(inkRgb);
        double groundLightness = Oklch.fromRgb(groundRgb).l();
        Search search = new Search(ink, alpha, groundRgb, required);

        // Darker: search from the ink (or the ground's lightness, if the ink is lighter) down to 0.
        Optional<Proposal> darker = search.between(Math.min(ink.l(), groundLightness), 0);
        // Lighter: from the ink (or the ground's lightness) up to 1.
        Optional<Proposal> lighter = search.between(Math.max(ink.l(), groundLightness), 1);

        if (darker.isEmpty()) {
            return lighter;
        }
        if (lighter.isEmpty()) {
            return darker;
        }
        double darkerChange = Math.abs(Oklch.fromRgb(darker.get().rgb()).l() - ink.l());
        double lighterChange = Math.abs(Oklch.fromRgb(lighter.get().rgb()).l() - ink.l());
        return lighterChange < darkerChange ? lighter : darker;
    }

    /** The fixed inputs of one search, so the helper methods do not need five parameters each. */
    private record Search(Oklch ink, double alpha, int groundRgb, double required) {

        /**
         * Finds the lightness closest to {@code start} that meets the ratio, searching towards
         * {@code end} (0 or 1). Bisection keeps {@code pass} always meeting the ratio and
         * {@code fail} always missing it, and narrows the gap between them.
         */
        Optional<Proposal> between(double start, double end) {
            if (!meets(rgbAt(end))) {
                return Optional.empty();
            }
            if (meets(rgbAt(start))) {
                return Optional.of(proposal(rgbAt(start)));
            }
            double pass = end;
            double fail = start;
            for (int i = 0; i < SEARCH_STEPS; i++) {
                double mid = (pass + fail) / 2;
                if (meets(rgbAt(mid))) {
                    pass = mid;
                } else {
                    fail = mid;
                }
            }
            return Optional.of(proposal(rgbAt(pass)));
        }

        private int rgbAt(double lightness) {
            return new Oklch(lightness, ink.c(), ink.h()).toRgb();
        }

        private boolean meets(int rgb) {
            return ratio(rgb) >= required;
        }

        private double ratio(int rgb) {
            Rgba painted = new Rgba((rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff, alpha);
            return ContrastMath.ratio(
                    ContrastMath.compositeLuminance(painted, groundRgb), ContrastMath.luminance(groundRgb));
        }

        private Proposal proposal(int rgb) {
            return new Proposal(rgb, ratio(rgb));
        }
    }
}
