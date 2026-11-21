package dev.probe.colour;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class SrgbTest {

    /**
     * WCAG luminance uses toLinear and OKLCH's way back to sRGB uses toEncoded. If the two
     * curves ever disagree, a computed fix lands on a different colour from the one measured.
     */
    @Test
    void everyEightBitValueSurvivesTheRoundTrip() {
        for (int value = 0; value <= 255; value++) {
            double back = Srgb.toEncoded(Srgb.toLinear(value / 255.0)) * 255;
            assertThat((int) Math.round(back)).as("channel value %d", value).isEqualTo(value);
        }
    }
}
