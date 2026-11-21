package dev.probe.colour;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class RgbaTest {

    /** The report shows colours this way, so a translucent ink must keep its alpha. */
    @ParameterizedTest(name = "{0} {1} {2} at {3} -> {4}")
    @CsvSource({
        "0,   0,   0,   1,     #000000",
        "119, 119, 119, 1,     #777777",
        "255, 0,   0,   0.502, #ff000080",
        "255, 255, 255, 0,     #ffffff00",
    })
    void hexIncludesAlphaOnlyWhenTranslucent(int r, int g, int b, double alpha, String expected) {
        assertThat(new Rgba(r, g, b, alpha).hex()).isEqualTo(expected);
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource({"0x000000", "0x767676", "0x336699", "0xffffff"})
    void opaqueAndRgbAreInverses(String rgb) {
        int value = Integer.decode(rgb);
        assertThat(Rgba.opaque(value).rgb()).isEqualTo(value);
        assertThat(Rgba.opaque(value).alpha()).isEqualTo(1);
    }
}
