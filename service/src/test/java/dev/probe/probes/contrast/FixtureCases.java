package dev.probe.probes.contrast;

import static org.assertj.core.api.Assertions.assertThat;

import com.microsoft.playwright.Page;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.BiConsumer;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DynamicTest;
import tools.jackson.databind.json.JsonMapper;

/**
 * Fixture pages declare their test cases in HTML: each element with {@code data-case="name"}
 * is one case, and its {@code data-expect-*} attributes say what the probe should report.
 * This class matches the selectors a probe produced back to those elements.
 */
public final class FixtureCases {

    public static final JsonMapper JSON = JsonMapper.builder().build();

    private static final String RESOLVE = """
            selectors => {
              const cases = Array.from(document.querySelectorAll('[data-case]'));
              const expectations = element => Object.fromEntries(element.getAttributeNames()
                  .filter(name => name.startsWith('data-expect-'))
                  .map(name => [name.slice('data-expect-'.length), element.getAttribute(name)]));
              return {
                cases: cases.map(element => ({ name: element.dataset.case, expect: expectations(element) })),
                found: selectors.map(selector => {
                  const matches = document.querySelectorAll(selector);
                  return {
                    selector,
                    matches: matches.length,
                    caseIndex: matches.length === 1 ? cases.indexOf(matches[0]) : -1,
                  };
                }),
              };
            }
            """;

    /** @param expect the data-expect-* attributes, keyed without the prefix ("ink", "skip", ...) */
    public record Case(String name, Map<String, String> expect) {

        /**
         * The expectations, after checking that every key is one the caller checks. Without this
         * a misspelt attribute (data-expect-wrost) would be ignored and its case would pass
         * without checking anything.
         */
        public Map<String, String> expectOnly(Set<String> known) {
            List<String> unknown = expect.keySet().stream().filter(key -> !known.contains(key)).sorted().toList();
            if (!unknown.isEmpty()) {
                throw new IllegalArgumentException("Case '" + name + "' has data-expect-* attributes no check reads: "
                        + unknown + ". Known: " + known.stream().sorted().toList());
            }
            return expect;
        }
    }

    public record Found(String selector, int matches, int caseIndex) {}

    public record Resolution(List<Case> cases, List<Found> found) {

        /** Every selector reported for this case. */
        public List<String> selectorsFor(int caseIndex) {
            return found.stream()
                    .filter(f -> f.caseIndex() == caseIndex)
                    .map(Found::selector)
                    .toList();
        }

        /** The one selector the probe reported for this case; fails if there is not exactly one. */
        String selectorFor(int caseIndex) {
            List<String> selectors = selectorsFor(caseIndex);
            assertThat(selectors).as("report entries for this case").hasSize(1);
            return selectors.getFirst();
        }

        /** Strict mode for fixtures: the probe reported nothing outside the declared cases. */
        void assertEverySelectorMatchesOneCase() {
            assertThat(found).allSatisfy(f -> {
                assertThat(f.matches()).as("elements matched by %s", f.selector()).isEqualTo(1);
                assertThat(f.caseIndex()).as("%s is a declared case", f.selector()).isNotNegative();
            });
        }

        /**
         * One JUnit test per declared case, named after it. {@code BiConsumer<Case, String>} is a
         * function taking two arguments and returning nothing, here (case, selector).
         */
        public Stream<DynamicTest> perCase(BiConsumer<Case, String> check) {
            return IntStream.range(0, cases.size()).mapToObj(i -> DynamicTest.dynamicTest(
                    cases.get(i).name(), () -> check.accept(cases.get(i), selectorFor(i))));
        }
    }

    private FixtureCases() {}

    public static Resolution resolve(Page page, List<String> selectors) {
        return JSON.convertValue(page.evaluate(RESOLVE, selectors), Resolution.class);
    }

    /** The string an enum value is written as in JSON, e.g. "loading-skeleton". */
    public static String jsonName(Enum<?> value) {
        return value == null ? null : JSON.convertValue(value, String.class);
    }
}
