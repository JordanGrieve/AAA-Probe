package dev.probe.summary;

import static dev.probe.summary.Reports.JSON;
import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.audit.AuditReport.HumanReview;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.RuleContent;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.Stream;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.Arguments;
import org.junit.jupiter.params.provider.MethodSource;
import tools.jackson.databind.JsonNode;

/**
 * The engine computes a finding's key and fingerprint exactly as the viewer does, or probe summary
 * would never find the decisions people record there. Both sides check the same vectors,
 * {@code schema/decision-key-vectors.json}, against the same real reports in
 * {@code web/fixtures/} (the viewer in {@code web/tests/unit/decisions.test.ts}).
 */
class FindingKeyTest {

    /** Maven runs tests from service/, so the repository root is one level up. */
    private static final Path REPO = Path.of("..");
    private static final Path VECTORS = REPO.resolve("schema").resolve("decision-key-vectors.json");

    static Stream<Arguments> vectors() throws IOException {
        JsonNode file = JSON.readTree(Files.readString(VECTORS, StandardCharsets.UTF_8));
        List<Arguments> out = new ArrayList<>();
        for (JsonNode v : file.get("vectors")) {
            out.add(Arguments.of(v.get("about").asString(), v.get("fixture").asString(), v.get("pointer").asString(),
                    v.get("key").asString(), v.get("fingerprint").asString()));
        }
        return out.stream();
    }

    @ParameterizedTest(name = "{0}")
    @MethodSource("vectors")
    void matchesTheSharedVectors(String about, String fixture, String pointer, String key, String fingerprint)
            throws IOException {
        JsonNode report = JSON.readTree(Files.readString(REPO.resolve("web").resolve("fixtures").resolve(fixture + ".json"),
                StandardCharsets.UTF_8));
        JsonNode node = report.at(pointer);
        assertThat(node.isMissingNode()).as("%s%s names a finding", fixture, pointer).isFalse();

        if (pointer.startsWith("/axe/")) {
            RuleFinding finding = JSON.treeToValue(node, RuleFinding.class);
            assertThat(FindingKey.key(finding)).isEqualTo(key);
            assertThat(FindingKey.fingerprint(finding)).isEqualTo(fingerprint);
        } else if (pointer.startsWith("/needsHuman/")) {
            HumanReview finding = JSON.treeToValue(node, HumanReview.class);
            assertThat(FindingKey.key(finding)).isEqualTo(key);
            assertThat(FindingKey.fingerprint(finding)).isEqualTo(fingerprint);
        } else {
            ContrastFinding finding = JSON.treeToValue(node, ContrastFinding.class);
            assertThat(FindingKey.key(finding)).isEqualTo(key);
            assertThat(FindingKey.fingerprint(finding)).isEqualTo(fingerprint);
        }
    }

    /** The vectors cover every kind of finding a decision can be about. */
    @Test
    void vectorsCoverEachKindOfFinding() throws IOException {
        List<String> pointers = vectors().map(a -> (String) a.get()[2]).toList();
        assertThat(pointers).anyMatch(p -> p.startsWith("/failed/"))
                .anyMatch(p -> p.startsWith("/needsHuman/"))
                .anyMatch(p -> p.startsWith("/axe/failed/"))
                .anyMatch(p -> p.startsWith("/axe/needsHuman/"));
    }

    /** A report from before findings carried about falls back to the rule id the viewer would have seen. */
    @Test
    void fallsBackToTheRuleIdWithoutAbout() {
        ContrastFinding grey = Reports.grey777();
        ContrastFinding noAbout = new ContrastFinding(grey.probe(), grey.criteria(), grey.selector(), grey.text(),
                grey.fontSizePx(), grey.fontWeight(), grey.largeText(), grey.ink(), grey.ground(), grey.ratio(),
                grey.requiredAa(), grey.requiredAaa(), grey.exemption(), grey.fixes(), grey.unavailableFixes(), null, null);
        RuleFinding rule = Reports.rule("made-up-rule", "1.1.1", "A", "img", null, List.of());

        assertThat(FindingKey.CONTRAST_RULE).isEqualTo(RuleContent.CONTRAST_RULE);
        assertThat(FindingKey.key(noAbout)).isEqualTo(FindingKey.key(grey)).isEqualTo("text-contrast|main > p");
        assertThat(rule.about()).isNull();
        assertThat(FindingKey.key(rule)).isEqualTo("made-up-rule|img");
    }
}
