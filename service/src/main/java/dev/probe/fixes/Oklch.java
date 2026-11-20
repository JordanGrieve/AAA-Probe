package dev.probe.fixes;

/**
 * A colour in OKLCH: perceptual lightness L (0 to 1), chroma C (0 up to about 0.37 in sRGB)
 * and hue h in degrees. Changing only L keeps a colour recognisably "the same colour, lighter
 * or darker", which is what a contrast fix should do.
 *
 * <p>Conversions follow Björn Ottosson's OKLab definition (https://bottosson.github.io/posts/oklab/).
 */
record Oklch(double l, double c, double h) {

    /** How far outside 0 to 1 a linear channel may stray and still count as in gamut. */
    private static final double GAMUT_EPSILON = 1e-6;
    private static final int CHROMA_STEPS = 30;
    /**
     * Greys come out of the matrices with chroma around 0.00001 of rounding noise. Anything
     * below this is treated as grey; the smallest visible tint is about 0.02.
     */
    private static final double ACHROMATIC = 0.0005;

    static Oklch fromRgb(int rgb) {
        double r = toLinear(((rgb >> 16) & 0xff) / 255.0);
        double g = toLinear(((rgb >> 8) & 0xff) / 255.0);
        double b = toLinear((rgb & 0xff) / 255.0);

        double l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        double m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        double s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);

        double labL = 0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s;
        double labA = 1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s;
        double labB = 0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s;

        double chroma = Math.hypot(labA, labB);
        if (chroma < ACHROMATIC) {
            // A grey: keep it exactly grey rather than letting noise tint one channel.
            return new Oklch(labL, 0, 0);
        }
        double hue = Math.toDegrees(Math.atan2(labB, labA));
        return new Oklch(labL, chroma, hue < 0 ? hue + 360 : hue);
    }

    /**
     * Converts to 8-bit sRGB. If the colour lies outside sRGB, chroma is reduced at the same
     * lightness and hue until it fits, rather than clipping channels (which shifts lightness).
     */
    int toRgb() {
        double low = 0;
        double high = c;
        if (linearRgb(l, c, h) != null) {
            return encode(linearRgb(l, c, h));
        }
        // Bisection: halve the interval each step, keeping `low` always in gamut.
        for (int i = 0; i < CHROMA_STEPS; i++) {
            double mid = (low + high) / 2;
            if (linearRgb(l, mid, h) != null) {
                low = mid;
            } else {
                high = mid;
            }
        }
        return encode(linearRgb(l, low, h));
    }

    /** Linear-light sRGB channels, or null if the colour is outside sRGB. */
    private static double[] linearRgb(double lightness, double chroma, double hueDegrees) {
        double a = chroma * Math.cos(Math.toRadians(hueDegrees));
        double b = chroma * Math.sin(Math.toRadians(hueDegrees));

        double l = Math.pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3);
        double m = Math.pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3);
        double s = Math.pow(lightness - 0.0894841775 * a - 1.2914855480 * b, 3);

        double[] rgb = {
            4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
            -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
            -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s,
        };
        for (double channel : rgb) {
            if (channel < -GAMUT_EPSILON || channel > 1 + GAMUT_EPSILON) {
                return null;
            }
        }
        return rgb;
    }

    private static int encode(double[] linear) {
        int r = to8Bit(linear[0]);
        int g = to8Bit(linear[1]);
        int b = to8Bit(linear[2]);
        return (r << 16) | (g << 8) | b;
    }

    private static int to8Bit(double linear) {
        double clamped = Math.min(1, Math.max(0, linear));
        double encoded = clamped <= 0.0031308 ? 12.92 * clamped : 1.055 * Math.pow(clamped, 1 / 2.4) - 0.055;
        return (int) Math.round(encoded * 255);
    }

    private static double toLinear(double encoded) {
        return encoded <= 0.04045 ? encoded / 12.92 : Math.pow((encoded + 0.055) / 1.055, 2.4);
    }
}
