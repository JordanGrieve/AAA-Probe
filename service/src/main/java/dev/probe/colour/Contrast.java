package dev.probe.colour;

/**
 * WCAG 2.2 relative luminance and contrast ratio.
 *
 * <p>Ratios are never rounded here. WCAG thresholds are exact: 4.499 does not meet 4.5,
 * so any rounding for display must round down.
 */
public final class Contrast {

    private Contrast() {}

    /** Contrast ratio between two luminances, from 1 to 21, whichever is lighter. */
    public static double ratio(double luminanceA, double luminanceB) {
        double lighter = Math.max(luminanceA, luminanceB);
        double darker = Math.min(luminanceA, luminanceB);
        return (lighter + 0.05) / (darker + 0.05);
    }

    /** Relative luminance of an opaque colour, 0xRRGGBB. */
    public static double luminance(int rgb) {
        return luminance((rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff);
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
        return luminance(r, g, b);
    }

    /** Channels 0 to 255; fractions allowed, since blending produces them. */
    private static double luminance(double r, double g, double b) {
        return 0.2126 * Srgb.toLinear(r / 255) + 0.7152 * Srgb.toLinear(g / 255) + 0.0722 * Srgb.toLinear(b / 255);
    }
}
