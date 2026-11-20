package dev.probe.probes.contrast;

import dev.probe.probes.contrast.InkReport.Rgba;

/**
 * WCAG 2.2 contrast arithmetic.
 *
 * <p>Ratios are never rounded here. WCAG thresholds are exact: 4.499 does not meet 4.5,
 * so any rounding for display must round down.
 */
public final class ContrastMath {

    /** 18pt, in CSS pixels. */
    static final double LARGE_TEXT_PX = 24;
    /** 14pt, in CSS pixels, when bold. */
    static final double LARGE_BOLD_TEXT_PX = 14 * 4.0 / 3;
    static final int BOLD_WEIGHT = 700;
    /** Computed font sizes are floats; allow for 18.6666 versus 18.6667. */
    private static final double SIZE_EPSILON = 0.001;

    private ContrastMath() {}

    /** Relative luminance of an sRGB colour with channels 0 to 255 (fractions allowed). */
    static double relativeLuminance(double r, double g, double b) {
        return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
    }

    /**
     * WCAG 2.2 uses 0.04045 as the threshold (earlier versions printed 0.03928). For 8-bit
     * channels the two give the same result.
     */
    private static double linear(double channel) {
        double c = channel / 255;
        return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }

    /** Contrast ratio between two luminances, from 1 to 21, whichever is lighter. */
    public static double ratio(double luminanceA, double luminanceB) {
        double lighter = Math.max(luminanceA, luminanceB);
        double darker = Math.min(luminanceA, luminanceB);
        return (lighter + 0.05) / (darker + 0.05);
    }

    /**
     * Luminance of translucent ink painted over an opaque ground pixel. Browsers blend in
     * gamma-encoded sRGB, so this blends the 0 to 255 values directly, as they do.
     */
    public static double compositeLuminance(Rgba ink, int groundRgb) {
        double a = ink.alpha();
        double r = a * ink.r() + (1 - a) * ((groundRgb >> 16) & 0xff);
        double g = a * ink.g() + (1 - a) * ((groundRgb >> 8) & 0xff);
        double b = a * ink.b() + (1 - a) * (groundRgb & 0xff);
        return relativeLuminance(r, g, b);
    }

    public static double luminance(int rgb) {
        return relativeLuminance((rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff);
    }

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
