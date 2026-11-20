package dev.probe.probes.contrast;

import com.fasterxml.jackson.annotation.JsonProperty;

/**
 * Why a piece of text was not measured. Every skipped element carries one, so the report can
 * say what it left out instead of dropping it silently.
 *
 * <p>An enum is a fixed set of named values. {@code @JsonProperty} maps each one to the string
 * the JavaScript sends (and that JSON output will use), so an unknown string fails loudly.
 */
public enum SkipReason {
    /** display: none, visibility: hidden, or inside something that is. */
    @JsonProperty("hidden") HIDDEN,
    /** The text has no painted area, for example font-size: 0. */
    @JsonProperty("zero-size") ZERO_SIZE,
    /** Inside a clipping box of 1px or less: the usual screen-reader-only pattern. */
    @JsonProperty("visually-hidden") VISUALLY_HIDDEN,
    @JsonProperty("loading-skeleton") LOADING_SKELETON,
    /** background-clip: text paints the glyphs with a background, which ink sampling cannot see. */
    @JsonProperty("background-clipped-text") BACKGROUND_CLIPPED_TEXT,
    @JsonProperty("unresolvable-colour") UNRESOLVABLE_COLOUR,
    @JsonProperty("transparent") TRANSPARENT,
    /** Never fully inside the viewport and uncovered, even after scrolling to it. */
    @JsonProperty("obscured-or-offscreen") OBSCURED_OR_OFFSCREEN,
    /** The per-page screenshot budget ran out before this text was reached. */
    @JsonProperty("scan-limit-reached") SCAN_LIMIT_REACHED,
    /** Its glyph boxes covered no whole pixel, so there was no ground to sample. */
    @JsonProperty("no-ground-pixels") NO_GROUND_PIXELS
}
