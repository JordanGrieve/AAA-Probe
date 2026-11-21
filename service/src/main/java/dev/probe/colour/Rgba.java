package dev.probe.colour;

/** An sRGB colour: channels 0 to 255, alpha 0 to 1. */
public record Rgba(int r, int g, int b, double alpha) {

    /** A fully opaque colour from 0xRRGGBB. */
    public static Rgba opaque(int rgb) {
        return new Rgba((rgb >> 16) & 0xff, (rgb >> 8) & 0xff, rgb & 0xff, 1);
    }

    /** The same colour painted at another opacity. */
    public Rgba withAlpha(double newAlpha) {
        return new Rgba(r, g, b, newAlpha);
    }

    /** The colour without alpha, as 0xRRGGBB. */
    public int rgb() {
        return (r << 16) | (g << 8) | b;
    }

    /** #rrggbb, or #rrggbbaa when the colour is translucent. */
    public String hex() {
        String rgb = String.format("#%06x", rgb());
        if (alpha >= 1) {
            return rgb;
        }
        return rgb + String.format("%02x", (int) Math.round(alpha * 255));
    }
}
