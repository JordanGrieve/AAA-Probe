package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.probe.audit.AuditReport.About;
import dev.probe.audit.AuditReport.Owner;
import dev.probe.browser.PageLoader;
import dev.probe.probes.axe.AxeProbe;
import dev.probe.probes.contrast.FixtureCases;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;

/**
 * The rule content in {@code content/rules.json}: one entry for every rule Probe can report,
 * written in plain words. The list of axe rules is not copied by hand: it comes from running the
 * vendored axe-core with Probe's own options, so an axe upgrade that adds a rule fails here until
 * the rule is written up.
 */
class RuleContentTest {

    /** Every axe rule Probe runs, mapped to the criteria its tags name. */
    private static Map<String, List<String>> axeRulesRun;

    @BeforeAll
    static void runAxe() throws Exception {
        URI page = RuleContentTest.class.getResource("/probes/selftest/axe.html").toURI();
        AxeAudit audit = new AxeAudit(new AxeProbe(FixtureCases.JSON));
        axeRulesRun = new PageLoader().withPage(page, p -> audit.run(p).rulesRun());
    }

    private static Set<String> written(String probe) {
        return RuleContent.entries().stream()
                .filter(e -> e.probe().equals(probe))
                .map(RuleContent.Entry::id)
                .collect(Collectors.toSet());
    }

    @Test
    void everyAxeRuleProbeRunsHasAnEntry() {
        // Not vacuous: axe 4.14.1 runs 65 rules with Probe's WCAG tags, its contrast rules off.
        assertThat(axeRulesRun).as("axe rules Probe runs").hasSizeGreaterThan(60);
        assertThat(written("axe")).as("axe rules with an entry in content/rules.json")
                .containsAll(axeRulesRun.keySet());
    }

    /** An entry for a rule that never runs would be dead text, probably a misspelt id. */
    @Test
    void everyAxeEntryIsARuleProbeRuns() {
        assertThat(axeRulesRun.keySet()).as("axe rules Probe runs").containsAll(written("axe"));
        assertThat(axeRulesRun.keySet()).as("axe's own contrast rules stay off")
                .doesNotContainAnyElementsOf(List.of("color-contrast", "color-contrast-enhanced"));
    }

    /** The criteria in the file are axe's own tags for the rule, not a second, hand-kept list. */
    @Test
    void eachAxeEntryNamesTheCriteriaAxeTagsItWith() {
        for (RuleContent.Entry entry : RuleContent.entries()) {
            if (entry.probe().equals("axe")) {
                assertThat(entry.criteria()).as(entry.id())
                        .containsExactlyInAnyOrderElementsOf(axeRulesRun.get(entry.id()));
            }
        }
    }

    @Test
    void theContrastProbeHasItsOwnEntry() {
        assertThat(written("contrast")).containsExactly(RuleContent.CONTRAST_RULE);
        assertThat(RuleContent.about(RuleContent.CONTRAST_RULE).criteria()).containsExactly("1.4.3", "1.4.6");
        assertThat(RuleContent.entries()).extracting(RuleContent.Entry::probe).allMatch(p -> Set.of("axe", "contrast", "keyboard", "voice", "reflow", "structure", "alt").contains(p));
    }

    /**
     * Each entry is complete and short: one plain sentence for the problem, who it affects, who
     * fixes it, and criteria that exist in WCAG 2.2.
     */
    @Test
    void everyEntryIsCompleteAndPlain() {
        Set<String> wcag = CoverageMap.criteria().stream().map(CoverageMap.Criterion::criterion).collect(Collectors.toSet());
        for (RuleContent.Entry entry : RuleContent.entries()) {
            String id = entry.id();
            assertThat(entry.summary()).as("%s summary", id).isNotBlank().endsWith(".").doesNotContain(". ")
                    .hasSizeLessThanOrEqualTo(160);
            String lower = entry.summary().toLowerCase(Locale.ROOT);
            assertThat(List.of("wcag", "aria", "criterion", "success criteria"))
                    .as("%s summary uses no jargon", id).noneMatch(lower::contains);
            assertThat(entry.affects()).as("%s affects", id).isNotBlank().doesNotEndWith(".");
            assertThat(entry.owners()).as("%s owners", id).isNotEmpty().doesNotHaveDuplicates().doesNotContainNull();
            assertThat(entry.criteria()).as("%s criteria", id).isNotEmpty().allMatch(wcag::contains);
        }
    }

    @Test
    void aboutCopiesTheEntry() {
        About about = RuleContent.about("image-alt");

        assertThat(about.rule()).isEqualTo("image-alt");
        assertThat(about.criteria()).containsExactly("1.1.1");
        assertThat(about.owners()).containsExactly(Owner.CONTENT, Owner.DEVELOPMENT);
        assertThat(about.affects()).contains("screen readers");
        assertThatThrownBy(() -> RuleContent.about("no-such-rule")).isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("no-such-rule");
    }

    /**
     * HANDOFF §10 and §14 for the content files: they never claim a page meets WCAG, and a rule's
     * text explains the problem without promising a fix (fixes are computed, never generic).
     */
    @Test
    void theContentMakesNoComplianceClaimAndPromisesNoFix() throws IOException {
        for (String file : List.of(RuleContent.FILE, CoverageMap.FILE)) {
            String text = read(file).toLowerCase(Locale.ROOT);
            assertThat(List.of("compliant", "compliance", "conform", "passes wcag", "certif", "score"))
                    .as("words %s must not use", file)
                    .allSatisfy(word -> assertThat(text).as(file).doesNotContain(word));
        }
        for (RuleContent.Entry entry : RuleContent.entries()) {
            String said = (entry.summary() + " " + entry.affects()).toLowerCase(Locale.ROOT);
            assertThat(List.of("fix", "should", "make sure", "ensure", "you must", "needs to be", "instead use"))
                    .as("%s explains the problem, it does not tell anyone what to do", entry.id())
                    .allSatisfy(word -> assertThat(said).as(entry.id()).doesNotContain(word));
        }
    }

    private static String read(String resource) throws IOException {
        try (InputStream in = RuleContentTest.class.getClassLoader().getResourceAsStream(resource)) {
            assertThat(in).as(resource + " on the classpath").isNotNull();
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        }
    }
}
