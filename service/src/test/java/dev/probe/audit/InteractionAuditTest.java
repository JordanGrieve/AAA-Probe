package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.Interaction;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.AuditReport.TabStop;
import dev.probe.audit.AuditReport.WalkEnded;
import dev.probe.browser.PageLoader;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import dev.probe.probes.interaction.InteractionProbe;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * The keyboard walk and voice control checks on their self-test page (probes/selftest/
 * interaction.html), which declares its cases in HTML, run in a real Chromium with real Tab
 * presses. HANDOFF §14: every broken element on the page must keep firing.
 */
class InteractionAuditTest {

    private static Interaction interaction;
    private static Resolution resolution;

    /** One (rule, state) pair reported for one selector. */
    private record Reported(String rule, String state, String selector) {}

    private static List<Reported> reported;

    @BeforeAll
    static void walkTheSelfTestPage() throws Exception {
        URI page = InteractionAuditTest.class.getResource("/probes/selftest/interaction.html").toURI();
        InteractionAudit audit = new InteractionAudit(new InteractionProbe(FixtureCases.JSON));
        new PageLoader().withPage(page, p -> {
            interaction = audit.run(p);
            reported = new ArrayList<>();
            interaction.failed().forEach(f -> reported.add(new Reported(f.rule(), "failed", f.selector())));
            interaction.needsHuman().forEach(f -> reported.add(new Reported(f.rule(), "needs-human", f.selector())));
            List<String> selectors = Stream.concat(reported.stream().map(Reported::selector),
                    interaction.keyboard().tabOrder().stream().map(TabStop::selector)).distinct().toList();
            resolution = FixtureCases.resolve(p, selectors);
            return null;
        });
    }

    @Test
    void selfTestPageStillHoldsAFailureForEachFocusRule() {
        assertThat(resolution.cases()).extracting(c -> c.expect().get("rule"))
                .contains("focus-visible", "focus-appearance", "focus-not-obscured", "focus-partly-obscured",
                        "pointer-only", "tabindex-positive", "focus-order-jump", "skip-link-target", "field-label-in-name");
    }

    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        List<Case> cases = resolution.cases();
        return IntStream.range(0, cases.size()).mapToObj(i -> DynamicTest.dynamicTest(
                cases.get(i).name(), () -> check(cases.get(i), resolution.selectorsFor(i))));
    }

    private static void check(Case expected, List<String> selectors) {
        Map<String, String> expect = expected.expectOnly(Set.of("rule", "state", "none"));
        List<Reported> forCase = reported.stream().filter(r -> selectors.contains(r.selector())).toList();
        if (expect.containsKey("rule")) {
            assertThat(selectors).as("the element was reported or reached").isNotEmpty();
            assertThat(forCase).as("what Probe reported for this element")
                    .contains(new Reported(expect.get("rule"), expect.get("state"), selectors.getFirst()));
        }
        if (expect.containsKey("none")) {
            List<String> forbidden = Arrays.asList(expect.get("none").split(" "));
            assertThat(forCase).as("rules that must not report this element").noneMatch(r -> forbidden.contains(r.rule()));
        }
    }

    @Test
    void walksEveryStopInTabOrderToTheEndOfThePage() {
        assertThat(interaction.keyboard().ended()).isEqualTo(WalkEnded.END_OF_PAGE);
        List<TabStop> order = interaction.keyboard().tabOrder();
        assertThat(order).extracting(TabStop::index).containsExactlyElementsOf(IntStream.rangeClosed(1, order.size()).boxed().toList());
        // tabindex 2 first, then the page's order; the clickable box and the label never.
        assertThat(order).extracting(TabStop::name).startsWith("Early stop", "Skip to content", "Under the bar")
                .contains("No focus style", "Your address", "In the bar").doesNotContain("Clickable box");
        assertThat(order.getLast().name()).isEqualTo("In the bar");
        assertThat(order).extracting(TabStop::selector).doesNotHaveDuplicates();
    }

    @Test
    void namesAndRolesComeFromTheAccessibilityTree() {
        TabStop email = interaction.keyboard().tabOrder().stream().filter(s -> s.name().equals("Your address"))
                .findFirst().orElseThrow();
        assertThat(email.role()).isEqualTo("textbox");
        assertThat(interaction.keyboard().tabOrder()).filteredOn(s -> s.name().equals("No focus style"))
                .extracting(TabStop::role).containsExactly("button");
    }

    @Test
    void eachFindingSaysWhatWasMeasuredAndWhichCriteria() {
        RuleFinding appearance = interaction.failed().stream().filter(f -> f.rule().equals("focus-appearance"))
                .findFirst().orElseThrow();
        assertThat(appearance.probe()).isEqualTo("keyboard");
        assertThat(appearance.criteria()).containsExactly("2.4.13");
        assertThat(appearance.level()).isEqualTo("AAA");
        assertThat(appearance.helpUrl()).isEqualTo("https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html");
        assertThat(appearance.messages().getFirst()).matches("Taking focus changed [\\d,]+ px² by at least 3:1; a 2px outline around it would cover [\\d,]+ px²\\.");
        assertThat(appearance.about().rule()).isEqualTo("focus-appearance");

        RuleFinding hidden = interaction.failed().stream().filter(f -> f.rule().equals("focus-not-obscured"))
                .findFirst().orElseThrow();
        assertThat(hidden.level()).as("2.4.11 is AA, 2.4.12 AAA: the lower").isEqualTo("AA");
        assertThat(hidden.messages().getFirst()).endsWith("covered by html > body > div:nth-of-type(2).");

        RuleFinding voice = interaction.failed().stream().filter(f -> f.rule().equals("field-label-in-name"))
                .findFirst().orElseThrow();
        assertThat(voice.probe()).isEqualTo("voice");
        assertThat(voice.messages().getFirst()).contains("“Email”", "“Your address”");
    }

    /** HANDOFF §10: no verdict words in what the report says, the same list the viewer holds its text to. */
    @Test
    void saysWhatItMeasuredWithoutAVerdict() {
        java.util.regex.Pattern verdict = java.util.regex.Pattern.compile(
                "\\b(complian(t|ce)|conform(s|ant|ance)?|pass(es|ed|ing)?|accessible|scor(e|es|ed|ing)|badges?)\\b|\\d\\s*%",
                java.util.regex.Pattern.CASE_INSENSITIVE);
        List<String> said = new ArrayList<>();
        Stream.concat(interaction.failed().stream(), interaction.needsHuman().stream()).forEach(f -> {
            said.add(f.description());
            said.addAll(f.messages());
            said.add(f.about().summary());
            said.add(f.about().affects());
        });
        assertThat(said).isNotEmpty().noneMatch(text -> verdict.matcher(text).find());
    }

    /**
     * WCAG 2.4.13's exception: the ring the browser draws itself isn't held to the size and
     * contrast. Built by hand, since how big the browser's own ring is depends on its version.
     */
    @Test
    void theBrowsersOwnRingIsNotHeldToFocusAppearance() {
        dev.probe.probes.interaction.KeyboardWalk.Rect box = new dev.probe.probes.interaction.KeyboardWalk.Rect(10, 10, 100, 30);
        dev.probe.probes.interaction.FocusChange small = new dev.probe.probes.interaction.FocusChange(200, 200, 500);
        java.util.function.Function<Boolean, Interaction> walked = browserRing -> InteractionAudit.of(
                new dev.probe.probes.interaction.KeyboardWalk(List.of(new dev.probe.probes.interaction.KeyboardWalk.TabStop(1,
                        new dev.probe.probes.interaction.KeyboardWalk.Focused("element", 1, "#b", "<button id=\"b\">Go</button>",
                                "Go", "button", 0, false, box, 10, false,
                                new dev.probe.probes.interaction.KeyboardWalk.Size(1280, 720), box,
                                new dev.probe.probes.interaction.KeyboardWalk.Cover(16, 0, null), browserRing),
                        small)),
                        dev.probe.probes.interaction.KeyboardWalk.Ended.END_OF_PAGE, List.of(), 0,
                        new dev.probe.probes.interaction.KeyboardWalk.AfterWalk(List.of(), List.of(), null)),
                List.of());

        assertThat(walked.apply(false).failed()).extracting(RuleFinding::rule).containsExactly("focus-appearance");
        assertThat(walked.apply(true).failed()).isEmpty();
    }

    @Test
    void listsEveryRuleItRan() {
        assertThat(interaction.rulesRun()).containsExactlyElementsOf(InteractionAudit.RULES.stream().map(InteractionAudit.Rule::id).toList());
    }

    @Test
    void reportsAKeyboardTrapAndStopsTheWalk() throws Exception {
        URI page = InteractionAuditTest.class.getResource("/pages/keyboard-trap.html").toURI();
        Interaction trapped = new PageLoader().withPage(page,
                p -> new InteractionAudit(new InteractionProbe(FixtureCases.JSON)).run(p));

        assertThat(trapped.keyboard().ended()).isEqualTo(WalkEnded.TRAPPED);
        assertThat(trapped.failed()).filteredOn(f -> f.rule().equals("keyboard-trap")).singleElement().satisfies(f -> {
            assertThat(f.selector()).isEqualTo("#first-in-loop");
            assertThat(f.messages().getFirst()).startsWith("Tab went round 2 elements: “Loop one”, “Loop two”");
        });
        assertThat(trapped.keyboard().tabOrder()).extracting(TabStop::name).containsExactly("Before", "Loop one", "Loop two");
        assertThat(trapped.needsHuman()).as("an unfinished walk can't say what Tab never reaches")
                .noneMatch(f -> f.rule().equals("pointer-only"));
    }

    @Test
    void aLoopThatEscapeLeavesIsNotATrap() throws Exception {
        URI page = URI.create(InteractionAuditTest.class.getResource("/pages/keyboard-trap.html").toURI() + "?escape");
        Interaction escaped = new PageLoader().withPage(page,
                p -> new InteractionAudit(new InteractionProbe(FixtureCases.JSON)).run(p));

        assertThat(escaped.keyboard().ended()).isEqualTo(WalkEnded.END_OF_PAGE);
        assertThat(escaped.failed()).noneMatch(f -> f.rule().equals("keyboard-trap"));
        assertThat(escaped.keyboard().tabOrder()).extracting(TabStop::name).contains("After");
    }
}
