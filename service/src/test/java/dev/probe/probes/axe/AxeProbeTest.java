package dev.probe.probes.axe;

import static org.assertj.core.api.Assertions.assertThat;

import com.microsoft.playwright.Page;
import dev.probe.browser.PageLoader;
import dev.probe.probes.RoutedPages;
import dev.probe.probes.axe.AxeResults.AxeNode;
import dev.probe.probes.axe.AxeResults.AxeRule;
import dev.probe.probes.contrast.FixtureCases;
import dev.probe.probes.contrast.FixtureCases.Case;
import dev.probe.probes.contrast.FixtureCases.Resolution;
import java.io.InputStream;
import java.net.URI;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Runs the real vendored axe-core on the axe self-test page (probes/selftest/axe.html), which declares its cases in HTML. */
class AxeProbeTest {

    /**
     * SHA-512 of axe.min.js from the axe-core 4.14.1 npm package, whose tarball matched npm's
     * published integrity hash when it was vendored. Changing the file must change this line.
     */
    private static final String AXE_SHA512 =
            "e63e659f9806d7ae5bd40899043b0871a5062c5442b01b3f1a3edf5eaf50bf5c3a7104a72463293b4ad1b77c661a0d4e40e850dec89de9d6ece70a8c13a9af17";

    private static AxeResults results;
    private static Resolution resolution;

    /** One (rule, state) pair reported for one selector. */
    private record Reported(String rule, String state, String selector) {}

    private static List<Reported> reported;

    @BeforeAll
    static void runAxe() throws Exception {
        URI page = AxeProbeTest.class.getResource("/probes/selftest/axe.html").toURI();
        AxeProbe probe = new AxeProbe(FixtureCases.JSON);

        new PageLoader().withPage(page, p -> {
            results = probe.run(p);
            reported = new ArrayList<>();
            results.violations().forEach(rule -> add(rule, "failed"));
            results.incomplete().forEach(rule -> add(rule, "needs-human"));
            // Frame selectors cannot be matched in the top document; FixtureCases skips them.
            resolution = FixtureCases.resolve(p, reported.stream().map(Reported::selector)
                    .filter(s -> !s.contains(">>>")).distinct().toList());
            return null;
        });
    }

    private static void add(AxeRule rule, String state) {
        for (AxeNode node : rule.nodes()) {
            reported.add(new Reported(rule.id(), state, node.selector()));
        }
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
            assertThat(forCase).as("what axe reported for this element")
                    .contains(new Reported(expect.get("rule"), expect.get("state"), selectors.getFirst()));
        }
        if (expect.containsKey("none")) {
            List<String> forbidden = Arrays.asList(expect.get("none").split(" "));
            assertThat(forCase).as("rules that must not report this element")
                    .noneMatch(r -> forbidden.contains(r.rule()));
        }
    }

    @Test
    void runsThePinnedVersion() {
        assertThat(results.version()).isEqualTo(AxeProbe.AXE_VERSION);
        assertThat(results.rulesRun()).as("rules run").isPositive();
    }

    @Test
    void checksContentInsideFrames() {
        assertThat(results.framesNotChecked()).isZero();
        assertThat(reported).as("the image without alt text inside the iframe")
                .anyMatch(r -> r.rule().equals("image-alt") && r.selector().equals("iframe >>> frame >>> #framed"));
    }

    /**
     * A frame from another site is checked too, also when it runs in a process of its own, where
     * axe is reached through a DevTools session of the frame's own.
     */
    @ParameterizedTest(name = "site per process: {0}")
    @ValueSource(booleans = {false, true})
    void checksContentInsideFramesFromAnotherSite(boolean sitePerProcess) {
        Map<String, String> pages = Map.of(
                "http://one.test/", "<!doctype html><html lang=\"en\"><title>Top</title>"
                        + "<iframe title=\"Another site\" src=\"http://two.test/inner\"></iframe></html>",
                "http://two.test/inner", "<!doctype html><html lang=\"en\"><title>Inner</title>"
                        + "<img id=\"elsewhere\" src=\"data:image/gif;base64,R0lGODlhAQABAAAAACw=\" width=\"10\" height=\"10\"></html>");
        Function<Page, AxeResults> run = page -> {
            assertThat(RoutedPages.ownProcess(page.frames().get(1))).as("the frame runs in a process of its own")
                    .isEqualTo(sitePerProcess);
            return new AxeProbe(FixtureCases.JSON).run(page);
        };

        AxeResults found = sitePerProcess
                ? RoutedPages.withPageSitePerProcess(pages, "http://one.test/", run)
                : RoutedPages.withPage(pages, "http://one.test/", run);

        assertThat(found.framesNotChecked()).isZero();
        assertThat(found.violations()).filteredOn(rule -> rule.id().equals("image-alt"))
                .flatExtracting(AxeRule::nodes).extracting(AxeNode::selector)
                .containsExactly("iframe >>> frame >>> #elsewhere");
    }

    @Test
    void neverRunsItsOwnContrastRules() {
        assertThat(reported).noneMatch(r -> AxeProbe.DISABLED_RULES.contains(r.rule()));
    }

    /** WCAG only: every rule that reported something carries a WCAG tag. */
    @Test
    void runsOnlyWcagRules() {
        Stream.concat(results.violations().stream(), results.incomplete().stream())
                .forEach(rule -> assertThat(rule.tags()).as(rule.id()).anyMatch(AxeProbe.WCAG_TAGS::contains));
        assertThat(AxeProbe.WCAG_TAGS).doesNotContain("best-practice", "experimental");
    }

    @Test
    void axeExplainsEachElement() {
        AxeRule imageAlt = results.violations().stream().filter(r -> r.id().equals("image-alt")).findFirst().orElseThrow();

        assertThat(imageAlt.helpUrl()).startsWith("https://dequeuniversity.com/rules/axe/4.14/image-alt");
        assertThat(imageAlt.nodes()).allSatisfy(node -> {
            assertThat(node.messages()).isNotEmpty();
            assertThat(node.html()).startsWith("<img");
        });
    }

    @Test
    void theVendoredFileIsExactlyThePinnedOne() throws Exception {
        try (InputStream in = AxeProbeTest.class.getClassLoader().getResourceAsStream("probes/vendor/axe-core/axe.min.js")) {
            assertThat(in).as("axe.min.js on the classpath").isNotNull();
            byte[] digest = MessageDigest.getInstance("SHA-512").digest(in.readAllBytes());
            assertThat(HexFormat.of().formatHex(digest)).isEqualTo(AXE_SHA512);
        }
        assertThat(AxeProbeTest.class.getClassLoader().getResource("probes/vendor/axe-core/LICENSE"))
                .as("MPL 2.0 requires the licence to travel with the file").isNotNull();
    }
}
