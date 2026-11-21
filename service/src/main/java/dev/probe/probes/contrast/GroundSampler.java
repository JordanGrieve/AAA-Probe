package dev.probe.probes.contrast;

import dev.probe.colour.Contrast;
import dev.probe.colour.Rgba;
import dev.probe.probes.contrast.GlyphBox.Rect;
import java.awt.image.BufferedImage;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;

/**
 * Reads the ground from a screenshot taken with every glyph hidden, and measures the ink
 * against each ground pixel behind the text. Reports the worst pixel and the range, as the
 * brief asks for gradients and images, rather than an average that could hide a failure.
 */
final class GroundSampler {

    /**
     * @param worstRatio the lowest ratio of ink against any ground pixel behind the text
     * @param bestRatio the highest
     * @param worstGround the ground pixel that gave the worst ratio
     * @param pixels how many ground pixels were sampled
     */
    record GroundSample(double worstRatio, double bestRatio, Rgba worstGround, int pixels) {}

    private GroundSampler() {}

    static Optional<GroundSample> sample(BufferedImage screenshot, List<Rect> rects, Rgba ink) {
        double worst = Double.POSITIVE_INFINITY;
        double best = 0;
        int worstPixel = 0;
        int pixels = 0;
        // Pages repeat the same few ground colours, so each distinct colour is measured once.
        Map<Integer, Double> ratioByColour = new HashMap<>();

        for (Rect rect : rects) {
            // A pixel belongs to the box when its centre (i + 0.5) lies inside the box.
            int x0 = Math.max(0, (int) Math.ceil(rect.x() - 0.5));
            int y0 = Math.max(0, (int) Math.ceil(rect.y() - 0.5));
            int x1 = Math.min(screenshot.getWidth() - 1, (int) Math.floor(rect.x() + rect.width() - 0.5));
            int y1 = Math.min(screenshot.getHeight() - 1, (int) Math.floor(rect.y() + rect.height() - 0.5));
            for (int y = y0; y <= y1; y++) {
                for (int x = x0; x <= x1; x++) {
                    int rgb = screenshot.getRGB(x, y) & 0xffffff;
                    double ratio = ratioByColour.computeIfAbsent(rgb,
                            c -> Contrast.ratio(Contrast.compositeLuminance(ink, c), Contrast.luminance(c)));
                    pixels++;
                    if (ratio < worst) {
                        worst = ratio;
                        worstPixel = rgb;
                    }
                    best = Math.max(best, ratio);
                }
            }
        }
        if (pixels == 0) {
            return Optional.empty();
        }
        return Optional.of(new GroundSample(worst, best, Rgba.opaque(worstPixel), pixels));
    }
}
