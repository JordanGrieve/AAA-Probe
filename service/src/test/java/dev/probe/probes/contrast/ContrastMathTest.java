package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.probe.probes.contrast.InkReport.Rgba;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** Known WCAG values, worked out by hand from the formula. */
class ContrastMathTest {

    private static double ratio(int ink, int ground) {
        return ContrastMath.ratio(ContrastMath.luminance(ink), ContrastMath.luminance(ground));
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
        double ink = ContrastMath.compositeLuminance(new Rgba(0, 0, 0, alpha), 0xffffff);
        assertThat(ContrastMath.ratio(ink, ContrastMath.luminance(0xffffff))).isCloseTo(expected, within(0.001));
    }

    /** WCAG says "at least": exactly 4.5 meets 4.5, and 4.4999 does not round up to it. */
    @ParameterizedTest(name = "{1}:1 against {0}:1 required, met={2}")
    @CsvSource({
        "4.5, 4.5, true",
        "4.5, 4.4999, false",
        "7, 7.0001, true",
        "3, 2.9999, false",
    })
    void aRequirementIsMetAtExactlyTheRequiredRatio(double required, double ratio, boolean met) {
        assertThat(ContrastReport.Requirement.of(required, ratio).met()).isEqualTo(met);
    }

    @ParameterizedTest(name = "{0}px weight {1} large={2}")
    @CsvSource({
        "24, 400, true",
        "23.9, 400, false",
        "18.6667, 700, true",
        "18.6667, 600, false",
        "18.5, 700, false",
        "32, 100, true",
    })
    void largeTextIs18ptOr14ptBold(double px, int weight, boolean large) {
        assertThat(ContrastMath.isLargeText(px, weight)).isEqualTo(large);
    }
}
