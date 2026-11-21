package dev.probe.colour;

/**
 * The sRGB transfer function: the curve between the gamma-encoded values CSS and screenshots
 * use and linear light, which luminance and OKLab are computed from. Both directions live here
 * so WCAG luminance and OKLCH can never use two different curves.
 *
 * <p>Values are fractions, 0 to 1, not 0 to 255.
 */
public final class Srgb {

    private Srgb() {}

    /**
     * Encoded to linear. WCAG 2.2 uses 0.04045 as the threshold (earlier versions printed
     * 0.03928). For 8-bit channels the two give the same result.
     */
    public static double toLinear(double encoded) {
        return encoded <= 0.04045 ? encoded / 12.92 : Math.pow((encoded + 0.055) / 1.055, 2.4);
    }

    /** Linear to encoded: the inverse of {@link #toLinear}. */
    public static double toEncoded(double linear) {
        return linear <= 0.0031308 ? 12.92 * linear : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055;
    }
}
