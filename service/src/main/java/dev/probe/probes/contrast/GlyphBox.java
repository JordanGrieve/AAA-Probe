package dev.probe.probes.contrast;

import java.util.List;

/**
 * Where one text element's glyphs are at the current scroll position, from the in-page
 * {@code glyphBoxes()} call. Coordinates are CSS pixels relative to the viewport.
 *
 * @param inViewport every box is fully inside the viewport and not covered by another element
 */
record GlyphBox(int index, List<Rect> rects, boolean inViewport) {

    record Rect(double x, double y, double width, double height) {}
}
