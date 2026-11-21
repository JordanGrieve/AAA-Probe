package dev.probe.fixes;

import dev.probe.colour.Contrast;
import dev.probe.colour.Oklch;
import dev.probe.colour.Rgba;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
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
            return Rgba.opaque(rgb).hex();
        }
    }

    /** Each step halves the interval; 40 steps is far below one 8-bit level. */
    private static final int SEARCH_STEPS = 40;

    private ColourFix() {}

    /**
     * One place the new colour must work: a ground, the opacity it will be painted with, and
     * the ratio it must reach there.
     *
     * @param groundRgb the ground pixel to measure against (the worst one), 0xRRGGBB
     * @param alpha the opacity the new colour will be painted with (the element's effective
     *     opacity; the proposal itself is opaque)
     * @param required the ratio to meet, e.g. 4.5
     */
    public record Goal(int groundRgb, double alpha, double required) {}

    /**
     * @param inkRgb the current text colour, 0xRRGGBB
     * @param alpha the opacity the new colour will be painted with (the element's effective
     *     opacity; the proposal itself is opaque)
     * @param groundRgb the ground pixel to measure against (the worst one), 0xRRGGBB
     * @param required the ratio to meet, e.g. 4.5
     * @return the proposal, or empty if no colour at this opacity reaches the ratio
     */
    public static Optional<Proposal> closestMeeting(int inkRgb, double alpha, int groundRgb, double required) {
        return closestMeetingAll(inkRgb, List.of(new Goal(groundRgb, alpha, required)));
    }

    /**
     * The closest colour to the ink, same hue, that meets every goal at once: one colour
     * that can replace the ink everywhere it is used.
     *
     * <p>Each goal is searched on its own, in both directions. In one direction the goal
     * that needs the biggest change (the hardest ground) gives the colour that also clears the
     * easier ones, so every candidate is checked against every goal and the closest one that
     * meets them all wins. When the grounds sit on both sides of the ink (some lighter, some
     * darker), often no colour meets them all, and the result is empty.
     *
     * @return the proposal, whose ratio is the lowest across the goals; empty when no single
     *     colour meets every goal
     */
    public static Optional<Proposal> closestMeetingAll(int inkRgb, List<Goal> goals) {
        if (goals.isEmpty()) {
            throw new IllegalArgumentException("closestMeetingAll needs at least one goal");
        }
        Oklch ink = Oklch.fromRgb(inkRgb);
        List<Integer> candidates = new ArrayList<>();
        for (Goal goal : goals) {
            Search search = new Search(ink, goal);
            double groundLightness = Oklch.fromRgb(goal.groundRgb()).l();
            // Darker: search from the ink (or the ground's lightness, if the ink is lighter) down to 0.
            search.between(Math.min(ink.l(), groundLightness), 0).ifPresent(candidates::add);
            // Lighter: from the ink (or the ground's lightness) up to 1.
            search.between(Math.max(ink.l(), groundLightness), 1).ifPresent(candidates::add);
        }
        // Darker candidates come first, so on an exact tie the darker one wins.
        return candidates.stream()
                .filter(rgb -> goals.stream().allMatch(goal -> ratio(rgb, goal) >= goal.required()))
                .min(Comparator.comparingDouble(rgb -> Math.abs(Oklch.fromRgb(rgb).l() - ink.l())))
                .map(rgb -> new Proposal(rgb, goals.stream().mapToDouble(goal -> ratio(rgb, goal)).min().orElseThrow()));
    }

    /** The colour, painted at the goal's opacity, against the goal's ground. */
    private static double ratio(int rgb, Goal goal) {
        Rgba painted = Rgba.opaque(rgb).withAlpha(goal.alpha());
        return Contrast.ratio(
                Contrast.compositeLuminance(painted, goal.groundRgb()), Contrast.luminance(goal.groundRgb()));
    }

    /** The fixed inputs of one search: the ink being changed and the one goal it must meet. */
    private record Search(Oklch ink, Goal goal) {

        /**
         * Finds the lightness closest to {@code start} that meets the ratio, searching towards
         * {@code end} (0 or 1), and returns that colour as 0xRRGGBB. Bisection keeps
         * {@code pass} always meeting the ratio and {@code fail} always missing it, and narrows
         * the gap between them.
         */
        Optional<Integer> between(double start, double end) {
            if (!meets(rgbAt(end))) {
                return Optional.empty();
            }
            if (meets(rgbAt(start))) {
                return Optional.of(rgbAt(start));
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
            return Optional.of(rgbAt(pass));
        }

        private int rgbAt(double lightness) {
            return new Oklch(lightness, ink.c(), ink.h()).toRgb();
        }

        private boolean meets(int rgb) {
            return ratio(rgb, goal) >= goal.required();
        }
    }
}
