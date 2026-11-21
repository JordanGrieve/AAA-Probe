package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** The WCAG text rules: when a requirement is met, and what counts as large text. */
class ContrastMathTest {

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
