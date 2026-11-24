package dev.probe.probes.interaction;

import dev.probe.colour.Contrast;
import java.awt.image.BufferedImage;
import java.util.List;

/**
 * What changes on screen when an element takes focus: the same area photographed with focus
 * and without, compared pixel by pixel.
 *
 * <p>WCAG 2.4.7 (AA) asks that focus can be seen: here, that at least one pixel changes. WCAG
 * 2.4.13 (AAA) asks more of the indicator: an area at least as large as a 2 CSS pixel thick
 * perimeter of the element, where focused and unfocused pixels differ by at least 3:1. One
 * screenshot pixel is one CSS pixel (device scale factor 1), so pixel counts are areas in CSS
 * pixels.
 *
 * @param changedPixels pixels whose colour changed at all (beyond {@link #CHANNEL_TOLERANCE})
 * @param contrastingPixels pixels whose focused and unfocused colours differ by at least 3:1
 * @param requiredPixels the area of a 2px perimeter of the element's parts inside the window
 *     ({@link #requiredArea}): what 2.4.13 asks {@code contrastingPixels} to reach
 */
public record FocusChange(int changedPixels, int contrastingPixels, int requiredPixels) {

    /** A channel that moves by this much or less is rendering noise, not a change anyone sees. */
    static final int CHANNEL_TOLERANCE = 2;

    /** WCAG 2.4.13's change of contrast between the focused and unfocused states. */
    static final double REQUIRED_CHANGE = 3.0;

    /** Whether anything at all changed: WCAG 2.4.7 asks for no more. */
    public boolean visible() {
        return changedPixels > 0;
    }

    /** Whether the indicator is as large and as strong as WCAG 2.4.13 asks. */
    public boolean meetsAppearance() {
        return contrastingPixels >= requiredPixels;
    }

    /**
     * One box of the element inside the window, in CSS pixels: the element itself, or one line's
     * piece of an inline element that wraps. {@code cut*} says the window cuts off that edge.
     */
    public record Part(double x, double y, double width, double height,
            boolean cutTop, boolean cutRight, boolean cutBottom, boolean cutLeft) {}

    /**
     * The area 2.4.13 measures an indicator against: a 2px band just inside each part, along the
     * edges the window doesn't cut off. A wrapped link's outline goes round each line's piece, so
     * the band is each piece's, not one round the rectangle enclosing them all; and no indicator
     * can be photographed along an edge outside the window.
     */
    public static int requiredArea(List<Part> parts) {
        double area = 0;
        for (Part part : parts) {
            double w = Math.max(0, part.width());
            double h = Math.max(0, part.height());
            double innerW = Math.max(0, w - (part.cutLeft() ? 0 : 2) - (part.cutRight() ? 0 : 2));
            double innerH = Math.max(0, h - (part.cutTop() ? 0 : 2) - (part.cutBottom() ? 0 : 2));
            area += w * h - innerW * innerH;
        }
        return (int) Math.ceil(area);
    }

    /**
     * Compares two photographs of the same area.
     *
     * @param width the element's width inside the window, in CSS pixels
     * @param height the element's height inside the window, in CSS pixels
     */
    public static FocusChange between(BufferedImage focused, BufferedImage unfocused, double width, double height) {
        return between(focused, unfocused, perimeterArea(width, height));
    }

    /**
     * Compares two photographs of the same area.
     *
     * @param required the area the indicator must reach ({@link #requiredArea})
     */
    public static FocusChange between(BufferedImage focused, BufferedImage unfocused, int required) {
        if (focused.getWidth() != unfocused.getWidth() || focused.getHeight() != unfocused.getHeight()) {
            throw new IllegalArgumentException("The two photographs differ in size: " + focused.getWidth() + "x"
                    + focused.getHeight() + " and " + unfocused.getWidth() + "x" + unfocused.getHeight());
        }
        int changed = 0;
        int contrasting = 0;
        for (int y = 0; y < focused.getHeight(); y++) {
            for (int x = 0; x < focused.getWidth(); x++) {
                int a = focused.getRGB(x, y) & 0xFFFFFF;
                int b = unfocused.getRGB(x, y) & 0xFFFFFF;
                if (!differs(a, b)) {
                    continue;
                }
                changed++;
                if (Contrast.ratio(Contrast.luminance(a), Contrast.luminance(b)) >= REQUIRED_CHANGE) {
                    contrasting++;
                }
            }
        }
        return new FocusChange(changed, contrasting, required);
    }

    /**
     * The area of a 2px thick band just inside a width × height rectangle: the area WCAG 2.4.13
     * measures an indicator against. All of it when the element is 4px or less across.
     */
    static int perimeterArea(double width, double height) {
        double w = Math.max(0, width);
        double h = Math.max(0, height);
        double inner = Math.max(0, w - 4) * Math.max(0, h - 4);
        return (int) Math.ceil(w * h - inner);
    }

    private static boolean differs(int a, int b) {
        for (int shift = 0; shift <= 16; shift += 8) {
            if (Math.abs(((a >> shift) & 0xFF) - ((b >> shift) & 0xFF)) > CHANNEL_TOLERANCE) {
                return true;
            }
        }
        return false;
    }
}
