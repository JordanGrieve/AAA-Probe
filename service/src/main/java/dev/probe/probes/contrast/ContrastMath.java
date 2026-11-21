package dev.probe.probes.contrast;

/**
 * The WCAG 2.2 rules about text: what counts as large, and the ratio each level requires.
 * The colour arithmetic itself (luminance, ratio) is in {@link dev.probe.colour.Contrast}.
 */
final class ContrastMath {

    /** 18pt, in CSS pixels. */
    static final double LARGE_TEXT_PX = 24;
    /** 14pt, in CSS pixels, when bold. */
    static final double LARGE_BOLD_TEXT_PX = 14 * 4.0 / 3;
    static final int BOLD_WEIGHT = 700;
    /** Computed font sizes are floats; allow for 18.6666 versus 18.6667. */
    private static final double SIZE_EPSILON = 0.001;

    private ContrastMath() {}

    /** WCAG large-scale text: at least 18pt, or at least 14pt and bold. */
    static boolean isLargeText(double fontSizePx, int fontWeight) {
        return fontSizePx >= LARGE_TEXT_PX - SIZE_EPSILON
                || (fontWeight >= BOLD_WEIGHT && fontSizePx >= LARGE_BOLD_TEXT_PX - SIZE_EPSILON);
    }

    /** 1.4.3 (AA): 4.5, or 3 for large text. */
    static double requiredAa(boolean largeText) {
        return largeText ? 3 : 4.5;
    }

    /** 1.4.6 (AAA): 7, or 4.5 for large text. */
    static double requiredAaa(boolean largeText) {
        return largeText ? 4.5 : 7;
    }
}
