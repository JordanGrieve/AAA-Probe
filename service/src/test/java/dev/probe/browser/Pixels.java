package dev.probe.browser;

/** Comparing screenshot pixels in tests. Shared by the browser and audit tests of the evidence screenshot. */
public final class Pixels {

    /** How far JPEG at quality 80 may move a channel inside a flat area of colour. */
    static final int JPEG_TOLERANCE = 24;

    private Pixels() {}

    /** Whether two 0xRRGGBB colours are within JPEG's error of each other, channel by channel. */
    public static boolean near(int rgb, int expected) {
        for (int shift = 0; shift <= 16; shift += 8) {
            if (Math.abs(((rgb >> shift) & 0xff) - ((expected >> shift) & 0xff)) > JPEG_TOLERANCE) {
                return false;
            }
        }
        return true;
    }
}
