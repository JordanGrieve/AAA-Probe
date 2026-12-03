package dev.probe.probes;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.browser.PageLoader;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DynamicTest;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.TestFactory;

/**
 * The helpers every probe shares (probes/shared.js), run on their self-test page
 * (probes/selftest/shared.html) in Probe's own world, installed the way every probe's are.
 */
class SharedHelpersTest {

    /** A key no probe uses: the helpers installed on their own, so the test can call them. */
    private static final String KEY = "probe.shared.selftest";

    /**
     * Every data-case element, in the page and inside its open shadow roots, with what each
     * helper says about it.
     */
    private static final String READ_CASES = """
            () => {
              const helpers = window[Symbol.for('%s')];
              const found = [];
              const visit = (root) => {
                for (const element of root.querySelectorAll('*')) {
                  if (element.hasAttribute('data-case')) {
                    found.push(element);
                  }
                  if (element.shadowRoot) {
                    visit(element.shadowRoot);
                  }
                }
              };
              visit(document);
              return found.map((element) => {
                const selector = helpers.selectorFor(element);
                const inPage = element.getRootNode() === document;
                return {
                  name: element.dataset.case,
                  inShadowRoot: !inPage,
                  expectSelector: element.dataset.expectSelector ?? null,
                  selector,
                  findsOnlyIt: inPage ? document.querySelectorAll(selector).length === 1
                      && document.querySelector(selector) === element : null,
                  expectShown: element.dataset.expectShown ?? null,
                  shown: helpers.isShown(element),
                  expectHtml: element.dataset.expectHtml ?? null,
                  html: helpers.htmlOf(element),
                  outerHtml: element.outerHTML,
                };
              });
            }
            """.formatted(KEY);

    private static List<Map<String, Object>> cases;

    @BeforeAll
    @SuppressWarnings("unchecked") // evaluate returns plain lists and maps; READ_CASES's shape
    static void readCases() throws Exception {
        URI page = SharedHelpersTest.class.getResource("/probes/selftest/shared.html").toURI();
        cases = new PageLoader().withPage(page, p -> {
            try (ProbeWorld world = ProbeWorld.open(p)) {
                // shared.js is a function expression like a probe's, so the probe installer installs it.
                world.evaluate(ProbeScripts.installer("shared.js", KEY));
                return (List<Map<String, Object>>) world.evaluate(READ_CASES);
            }
        });
    }

    @TestFactory
    Stream<DynamicTest> eachDeclaredCase() {
        return cases.stream().map(c -> DynamicTest.dynamicTest((String) c.get("name"), () -> check(c)));
    }

    private static void check(Map<String, Object> c) {
        if (c.get("expectSelector") != null) {
            assertThat(c.get("selector")).as("selectorFor").isEqualTo(c.get("expectSelector"));
            if (c.get("inShadowRoot").equals(false)) {
                assertThat(c.get("findsOnlyIt")).as("the selector finds this element and no other").isEqualTo(true);
            }
        }
        if (c.get("expectShown") != null) {
            assertThat(c.get("shown")).as("isShown").isEqualTo(Boolean.parseBoolean((String) c.get("expectShown")));
        }
        if (c.get("expectHtml") != null) {
            String outer = (String) c.get("outerHtml");
            String expected = switch ((String) c.get("expectHtml")) {
                case "whole" -> outer;
                case "cut" -> outer.substring(0, 300) + "…";
                default -> throw new AssertionError("data-expect-html is 'whole' or 'cut', not " + c.get("expectHtml"));
            };
            assertThat(c.get("html")).as("htmlOf").isEqualTo(expected);
        }
    }

    /** Without these, a page whose shadow roots didn't attach, or whose cases went, would pass. */
    @Test
    void thePageHasCasesOfEveryKind() {
        assertThat(cases).as("cases inside shadow roots").filteredOn(c -> c.get("inShadowRoot").equals(true)).hasSize(3);
        assertThat(cases).as("selector cases").filteredOn(c -> c.get("expectSelector") != null).hasSizeGreaterThan(8);
        assertThat(cases).as("isShown cases, each way")
                .filteredOn(c -> c.get("expectShown") != null).extracting(c -> c.get("expectShown"))
                .contains("true", "false");
        assertThat(cases).as("htmlOf cases").filteredOn(c -> c.get("expectHtml") != null)
                .extracting(c -> c.get("expectHtml")).containsExactlyInAnyOrder("whole", "cut");
        assertThat(cases).as("the long case is long").filteredOn(c -> "cut".equals(c.get("expectHtml")))
                .allSatisfy(c -> assertThat(((String) c.get("outerHtml")).length()).isGreaterThan(300));
    }
}
