package dev.probe.probes.interaction;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.awt.image.BufferedImage;
import org.junit.jupiter.api.Test;

/** Comparing an element photographed with focus and without, with images drawn here pixel by pixel. */
class FocusChangeTest {

    private static final int WHITE = 0xFFFFFF;

    private static BufferedImage filled(int width, int height, int rgb) {
        BufferedImage image = new BufferedImage(width, height, BufferedImage.TYPE_INT_RGB);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                image.setRGB(x, y, rgb);
            }
        }
        return image;
    }

    /** A ring `thickness` pixels wide just inside the image's edge. */
    private static BufferedImage ringed(int width, int height, int thickness, int ring) {
        BufferedImage image = filled(width, height, WHITE);
        for (int y = 0; y < height; y++) {
            for (int x = 0; x < width; x++) {
                if (x < thickness || y < thickness || x >= width - thickness || y >= height - thickness) {
                    image.setRGB(x, y, ring);
                }
            }
        }
        return image;
    }

    @Test
    void theRequiredAreaIsA2pxBandInsideTheElement() {
        // 100 x 40: everything but the 96 x 36 middle.
        assertThat(FocusChange.perimeterArea(100, 40)).isEqualTo(100 * 40 - 96 * 36);
        // 3px across: all of it.
        assertThat(FocusChange.perimeterArea(3, 20)).isEqualTo(60);
        assertThat(FocusChange.perimeterArea(0, 20)).isZero();
    }

    @Test
    void aWholeElementInsideTheWindowNeedsItsFullBand() {
        assertThat(FocusChange.requiredArea(java.util.List.of(part(10, 10, 100, 40, false, false, false, false))))
                .isEqualTo(FocusChange.perimeterArea(100, 40));
    }

    /** A wrapped link: two 20 x 19 pieces far apart need a band round each, not round the 300 x 38 enclosing both. */
    @Test
    void aWrappedElementNeedsABandRoundEachPiece() {
        java.util.List<FocusChange.Part> pieces = java.util.List.of(
                part(280, 0, 20, 19, false, false, false, false), part(0, 19, 20, 19, false, false, false, false));

        assertThat(FocusChange.requiredArea(pieces)).isEqualTo(2 * (20 * 19 - 16 * 15));
        assertThat(FocusChange.requiredArea(pieces)).isLessThan(FocusChange.perimeterArea(300, 38));
    }

    /** No indicator can be photographed along an edge outside the window, so none is asked for there. */
    @Test
    void edgesTheWindowCutsOffNeedNoBand() {
        // Taller than the window: top edge in view, bottom cut off. Sides and top only.
        assertThat(FocusChange.requiredArea(java.util.List.of(part(36, 8, 1200, 700, false, false, true, false))))
                .isEqualTo(1200 * 700 - 1196 * 698);
        // Cut off at the top and the bottom: the two sides only.
        assertThat(FocusChange.requiredArea(java.util.List.of(part(36, 0, 1200, 720, true, false, true, false))))
                .isEqualTo(2 * 2 * 720);
        // Bigger than the window every way: nothing can be asked.
        assertThat(FocusChange.requiredArea(java.util.List.of(part(0, 0, 1280, 720, true, true, true, true)))).isZero();
    }

    private static FocusChange.Part part(double x, double y, double w, double h,
            boolean top, boolean right, boolean bottom, boolean left) {
        return new FocusChange.Part(x, y, w, h, top, right, bottom, left);
    }

    @Test
    void nothingChangedIsNotVisible() {
        FocusChange change = FocusChange.between(filled(50, 20, WHITE), filled(50, 20, WHITE), 50, 20);
        assertThat(change.visible()).isFalse();
        assertThat(change.changedPixels()).isZero();
    }

    @Test
    void renderingNoiseIsNotAChange() {
        FocusChange change = FocusChange.between(filled(50, 20, 0xFDFEFF), filled(50, 20, WHITE), 50, 20);
        assertThat(change.visible()).isFalse();
    }

    @Test
    void aBlack2pxRingMeetsFocusAppearance() {
        FocusChange change = FocusChange.between(ringed(50, 20, 2, 0x000000), filled(50, 20, WHITE), 50, 20);
        assertThat(change.visible()).isTrue();
        assertThat(change.contrastingPixels()).isEqualTo(FocusChange.perimeterArea(50, 20));
        assertThat(change.meetsAppearance()).isTrue();
    }

    @Test
    void aPaleRingIsVisibleButTooFaint() {
        // #cccccc on white is 1.6:1: seen, but under 3:1.
        FocusChange change = FocusChange.between(ringed(50, 20, 2, 0xCCCCCC), filled(50, 20, WHITE), 50, 20);
        assertThat(change.visible()).isTrue();
        assertThat(change.contrastingPixels()).isZero();
        assertThat(change.meetsAppearance()).isFalse();
    }

    @Test
    void aBlack1pxRingIsTooSmall() {
        FocusChange change = FocusChange.between(ringed(50, 20, 1, 0x000000), filled(50, 20, WHITE), 50, 20);
        assertThat(change.contrastingPixels()).isEqualTo(50 * 20 - 48 * 18);
        assertThat(change.meetsAppearance()).isFalse();
    }

    @Test
    void refusesPhotographsOfDifferentSizes() {
        assertThatThrownBy(() -> FocusChange.between(filled(50, 20, WHITE), filled(51, 20, WHITE), 50, 20))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
