package dev.probe.probes.contrast;

import static dev.probe.probes.contrast.FixtureCases.jsonName;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import dev.probe.probes.contrast.ContrastReport.TextContrast;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.InkReport.SkippedText;
import java.util.Arrays;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/**
 * Checks one declared case against a full contrast report. Supported attributes:
 * <ul>
 *   <li>data-expect-skip: the skip reason; nothing else is checked</li>
 *   <li>data-expect-worst / -best: ratio, within data-expect-tolerance (default 0.02)</li>
 *   <li>data-expect-worst-max / -best-min: bounds, for grounds that vary</li>
 *   <li>data-expect-aa / -aaa: "met" or "not-met"</li>
 *   <li>data-expect-large: "true" or "false"</li>
 *   <li>data-expect-caution: space-separated codes; absent means none</li>
 *   <li>data-expect-exemption: the code; absent means none</li>
 * </ul>
 */
final class ContrastCaseChecks {

    private static final double DEFAULT_TOLERANCE = 0.02;

    private static final Set<String> KNOWN = Set.of(
            "skip", "worst", "best", "worst-max", "best-min", "tolerance", "aa", "aaa", "large", "caution", "exemption");

    private ContrastCaseChecks() {}

    static void check(ContrastReport report, Case expected, String selector) {
        Map<String, String> expect = expected.expectOnly(KNOWN);
        if (expect.containsKey("skip")) {
            SkippedText skipped = report.skipped().stream()
                    .filter(s -> s.selector().equals(selector))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("expected skip '" + expect.get("skip") + "' but it was measured"));
            assertThat(jsonName(skipped.reason())).as("skip reason").isEqualTo(expect.get("skip"));
        } else {
            TextContrast measured = report.texts().stream()
                    .filter(t -> t.selector().equals(selector))
                    .findFirst()
                    .orElseThrow(() -> new AssertionError("expected a measurement but it was skipped: "
                            + report.skipped().stream().filter(s -> s.selector().equals(selector)).toList()));
            checkMeasured(measured, expect);
        }
    }

    private static void checkMeasured(TextContrast measured, Map<String, String> expect) {
        double tolerance = Double.parseDouble(expect.getOrDefault("tolerance", String.valueOf(DEFAULT_TOLERANCE)));
        if (expect.containsKey("worst")) {
            assertThat(measured.worstRatio()).as("worst ratio")
                    .isCloseTo(Double.parseDouble(expect.get("worst")), within(tolerance));
        }
        if (expect.containsKey("best")) {
            assertThat(measured.bestRatio()).as("best ratio")
                    .isCloseTo(Double.parseDouble(expect.get("best")), within(tolerance));
        }
        if (expect.containsKey("worst-max")) {
            assertThat(measured.worstRatio()).as("worst ratio")
                    .isLessThanOrEqualTo(Double.parseDouble(expect.get("worst-max")));
        }
        if (expect.containsKey("best-min")) {
            assertThat(measured.bestRatio()).as("best ratio")
                    .isGreaterThanOrEqualTo(Double.parseDouble(expect.get("best-min")));
        }
        if (expect.containsKey("aa")) {
            assertThat(measured.aa().met()).as("AA met").isEqualTo(parseMet(expect.get("aa")));
        }
        if (expect.containsKey("aaa")) {
            assertThat(measured.aaa().met()).as("AAA met").isEqualTo(parseMet(expect.get("aaa")));
        }
        if (expect.containsKey("large")) {
            assertThat(measured.largeText()).as("large text").isEqualTo(parseBoolean(expect.get("large")));
        }

        Set<String> expectedCautions = Arrays.stream(expect.getOrDefault("caution", "").split(" "))
                .filter(s -> !s.isBlank())
                .collect(Collectors.toSet());
        Set<String> actualCautions = measured.cautions().stream().map(FixtureCases::jsonName).collect(Collectors.toSet());
        assertThat(actualCautions).as("cautions").isEqualTo(expectedCautions);

        assertThat(jsonName(measured.exemption())).as("exemption").isEqualTo(expect.get("exemption"));
    }

    private static boolean parseMet(String value) {
        return switch (value) {
            case "met" -> true;
            case "not-met" -> false;
            default -> throw new IllegalArgumentException("Expected 'met' or 'not-met' but the fixture says: " + value);
        };
    }

    private static boolean parseBoolean(String value) {
        return switch (value) {
            case "true" -> true;
            case "false" -> false;
            default -> throw new IllegalArgumentException("Expected 'true' or 'false' but the fixture says: " + value);
        };
    }
}
