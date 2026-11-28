package dev.probe.audit;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.Images;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.browser.PageLoader;
import dev.probe.probes.alt.AltProbe;
import dev.probe.probes.alt.AltProbe.Image;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * The alt text alerts on their self-test page (probes/selftest/alt.html), which declares its cases
 * in HTML, in a real Chromium; and the wording of each alert, on images described by hand.
 */
class AltAuditTest {

    private static final AltAudit AUDIT = new AltAudit(new AltProbe(FixtureCases.JSON));

    private static Images images;
    private static Resolution resolution;

    private record Reported(String rule, String state, String selector) {}

    private static List<Reported> reported;

    @BeforeAll
    static void readTheSelfTestPage() throws Exception {
        URI page = AltAuditTest.class.getResource("/probes/selftest/alt.html").toURI();
        new PageLoader().withPage(page, p -> {
            images = AUDIT.run(p);
            reported = new ArrayList<>();
            images.needsHuman().forEach(f -> reported.add(new Reported(f.rule(), "needs-human", f.selector())));
            resolution = FixtureCases.resolve(p, reported.stream().map(Reported::selector).distinct().toList());
            return null;
        });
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
            assertThat(selectors).as("the element was reported").isNotEmpty();
            assertThat(forCase).as("what WCAG Checker reported for this element")
                    .contains(new Reported(expect.get("rule"), expect.get("state"), selectors.getFirst()));
        }
        if (expect.containsKey("none")) {
            List<String> forbidden = Arrays.asList(expect.get("none").split(" "));
            assertThat(forCase).as("rules that must not report this element").noneMatch(r -> forbidden.contains(r.rule()));
        }
    }

    @Test
    void everythingReportedIsADeclaredCase() {
        assertThat(resolution.found()).allSatisfy(f -> {
            assertThat(f.matches()).as("elements matched by %s", f.selector()).isEqualTo(1);
            assertThat(f.caseIndex()).as("%s is a declared case", f.selector()).isNotNegative();
        });
    }

    @Test
    void countsTheImagesItRead() {
        assertThat(images.imagesChecked()).as("every shown picture on the page").isEqualTo(9);
        assertThat(images.rulesRun()).containsExactly("alt-suspicious", "alt-long", "alt-redundant", "alt-decorative-large");
    }

    @Test
    void eachAlertSaysWhatItReadInPlainWords() {
        assertThat(only(image("IMG_1234.jpg")).messages().getFirst()).isEqualTo(
                "Its alt text is “IMG_1234.jpg”, a file name, so a screen reader reads out the file name instead of what the picture shows.");
        assertThat(only(image("photo")).messages().getFirst())
                .isEqualTo("Its alt text is “photo”, which says there is a picture but not what it shows.");
        assertThat(only(image("0042")).messages().getFirst())
                .isEqualTo("Its alt text is “0042”, which doesn't say what the picture shows.");
        assertThat(only(image("Picture of a dog")).messages().getFirst()).isEqualTo(
                "Its alt text starts “Picture of”: screen readers already say it is a picture, so people hear that twice."
                        + " Check that the rest says what it shows.");
        assertThat(only(image("x".repeat(151))).messages().getFirst()).isEqualTo(
                "Its alt text is 151 characters long. Check whether it is a description that belongs in the page's text,"
                        + " where everyone can read it.");
        assertThat(only(new Image("main > a > img", "<img>", "Shop now", 24, 24, "Shop now", "", "")).messages().getFirst())
                .isEqualTo("Its alt text (“Shop now”) is the same as its link's text, so screen reader users hear it twice.");
        assertThat(only(new Image("main > img", "<img>", "", 640, 360, "", "", "")).messages().getFirst()).isEqualTo(
                "It is 640 × 360 pixels and its alt text is empty, so screen readers skip it. Check that it is only decoration;"
                        + " if it shows something, its alt text should say what.");
        assertThat(AltAudit.of(List.of(image("A red bicycle leaning on a brick wall"))).needsHuman()).isEmpty();
        assertThat(AltAudit.of(List.of(new Image("main > img", "<img>", null, 640, 360, "", "", ""))).needsHuman())
                .as("no alt at all is axe-core's image-alt, not an alert").isEmpty();
    }

    /** No verdict words in what the report says, the same list the viewer holds its text to. */
    @Test
    void saysWhatItReadWithoutAVerdict() {
        Pattern verdict = Pattern.compile(
                "\\b(complian(t|ce)|conform(s|ant|ance)?|pass(es|ed|ing)?|accessible|scor(e|es|ed|ing)|badges?)\\b|\\d\\s*%",
                Pattern.CASE_INSENSITIVE);
        List<String> said = new ArrayList<>();
        images.needsHuman().forEach(f -> {
            said.add(f.description());
            said.addAll(f.messages());
            said.add(f.about().summary());
            said.add(f.about().affects());
        });
        assertThat(said).isNotEmpty().noneMatch(s -> verdict.matcher(s).find());
    }

    private static Image image(String alt) {
        return new Image("main > img", "<img alt>", alt, 80, 60, "", "", "");
    }

    private static RuleFinding only(Image image) {
        List<RuleFinding> found = AltAudit.of(List.of(image)).needsHuman();
        assertThat(found).as("alerts for alt %s", image.alt()).hasSize(1);
        return found.getFirst();
    }
}
