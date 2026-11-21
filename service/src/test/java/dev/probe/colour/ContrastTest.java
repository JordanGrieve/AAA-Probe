package dev.probe.colour;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Known WCAG values, worked out by hand from the formula. */
class ContrastTest {

    private static double ratio(int ink, int ground) {
        return Contrast.ratio(Contrast.luminance(ink), Contrast.luminance(ground));
    }

    /** @CsvSource gives each row as the method's arguments; 0x prefixes write hex numbers. */
    @ParameterizedTest(name = "{0} on {1} is {2}:1")
    @CsvSource({
        "0x000000, 0xffffff, 21.0",
        "0xffffff, 0x000000, 21.0",
        "0x777777, 0xffffff, 4.478",
        "0x767676, 0xffffff, 4.542",
        "0x5a5a5a, 0xffffff, 6.897",
        "0x949494, 0xffffff, 3.033",
        "0x336699, 0x336699, 1.0",
    })
    void ratiosMatchTheWcagFormula(String ink, String ground, double expected) {
        assertThat(ratio(Integer.decode(ink), Integer.decode(ground))).isCloseTo(expected, within(0.001));
    }

    @ParameterizedTest(name = "alpha {0} black over white is {1}:1")
    @CsvSource({
        "1.0, 21.0",
        "0.0, 1.0",
        "0.5, 3.977",
    })
    void translucentInkIsBlendedWithTheGroundFirst(double alpha, double expected) {
        double ink = Contrast.compositeLuminance(new Rgba(0, 0, 0, alpha), 0xffffff);
        assertThat(Contrast.ratio(ink, Contrast.luminance(0xffffff))).isCloseTo(expected, within(0.001));
    }
}
