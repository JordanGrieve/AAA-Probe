package dev.probe.probes.contrast;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/**
 * What the in-page {@code measureInk()} call returns: the ink of every text element it will
 * measure, every element it skipped and why, and what it could not look inside.
 *
 * <p>Records nested inside a record are just a way of grouping related types in one file.
 */
public record InkReport(List<TextInk> texts, List<SkippedText> skipped, List<Limitation> limitations) {

    /**
     * @param index identifies the element in later in-page calls (glyphBoxes, scrollToText)
     * @param ink the glyph colour with every opacity folded into its alpha
     * @param opacity the product of the element's and its ancestors' opacity (already in ink)
     * @param exemption why WCAG does not require contrast here, or null
     */
    public record TextInk(
            int index,
            String selector,
            String text,
            double fontSizePx,
            int fontWeight,
            double opacity,
            Rgba ink,
            Exemption exemption,
            List<Caution> cautions) {}

    /** An sRGB colour: channels 0 to 255, alpha 0 to 1. */
    public record Rgba(int r, int g, int b, double alpha) {

        public static Rgba opaque(int rgb) {
            return new Rgba((rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff, 1);
        }
    }

    public record SkippedText(String selector, String text, SkipReason reason) {}

    public record Limitation(LimitationKind kind, int count) {}

    public enum LimitationKind {
        @JsonProperty("shadow-root") SHADOW_ROOT,
        @JsonProperty("frame") FRAME
    }
}
