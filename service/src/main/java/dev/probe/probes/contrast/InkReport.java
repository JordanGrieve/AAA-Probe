package dev.probe.probes.contrast;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;

/**
 * What part 1 of the contrast probe returns: the ink of every measured text element,
 * every element it skipped and why, and what it could not look at yet.
 *
 * <p>Records nested inside a record are just a way of grouping related types in one file.
 */
public record InkReport(List<TextInk> texts, List<SkippedText> skipped, List<Limitation> limitations) {

    /**
     * @param ink the glyph colour with every opacity folded into its alpha
     * @param opacity the product of the element's and its ancestors' opacity (already in ink)
     */
    public record TextInk(String selector, String text, double fontSizePx, int fontWeight, double opacity, Rgba ink) {}

    /** An sRGB colour: channels 0 to 255, alpha 0 to 1. */
    public record Rgba(int r, int g, int b, double alpha) {}

    public record SkippedText(String selector, String text, SkipReason reason) {}

    public record Limitation(LimitationKind kind, int count) {}

    /**
     * An enum is a fixed set of named values. {@code @JsonProperty} maps each one to the
     * string the JavaScript sends, so an unknown string fails loudly instead of slipping by.
     */
    public enum SkipReason {
        @JsonProperty("hidden") HIDDEN,
        @JsonProperty("zero-size") ZERO_SIZE,
        @JsonProperty("loading-skeleton") LOADING_SKELETON,
        @JsonProperty("unresolvable-colour") UNRESOLVABLE_COLOUR,
        @JsonProperty("transparent") TRANSPARENT
    }

    public enum LimitationKind {
        @JsonProperty("shadow-root") SHADOW_ROOT,
        @JsonProperty("frame") FRAME
    }
}
