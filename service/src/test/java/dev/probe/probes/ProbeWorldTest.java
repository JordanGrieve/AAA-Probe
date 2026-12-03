package dev.probe.probes;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/**
 * Probe's own JavaScript world: what crosses into it and back, what the page can and can't
 * reach, and that it follows a frame to a new document and into frames from other sites.
 *
 * <p>Pages are answered by the test itself ({@link RoutedPages}), at made-up addresses such as
 * http://one.test/, so a test can put frames from two sites on one page.
 */
class ProbeWorldTest {

    /** A page that changes what it can, the way pages/tamper.html does, in its own world. */
    private static final String MEDDLING = "<!doctype html><title>Meddling</title><p id=\"p\">Text</p><script>"
            + "window.mine = 'the page'; Array.prototype.map = function () { return ['a lie']; };"
            + "</script>";

    @Test
    void argumentsAndResultsCrossAsJson() {
        Object result = inWorld(Map.of("http://one.test/", "<title>One</title>"), "http://one.test/",
                world -> world.evaluate("arg => ({ sum: arg.a + arg.b, list: [1, 'two', null, true], half: 0.5,"
                        + " notANumber: NaN, missing: undefined, text: arg.text })",
                        Map.of("a", 1, "b", 2, "text", "quote \" and line\nbreak")));

        assertThat(result).isInstanceOf(Map.class);
        Map<?, ?> map = (Map<?, ?>) result;
        assertThat(map.get("sum")).isEqualTo(3);
        assertThat(map.get("list")).isEqualTo(Arrays.asList(1, "two", null, true));
        assertThat(map.get("half")).isEqualTo(0.5);
        assertThat(map.containsKey("notANumber")).as("NaN is sent as null").isTrue();
        assertThat(map.get("notANumber")).isNull();
        assertThat(map.containsKey("missing")).as("an undefined property is left out").isFalse();
        assertThat(map.get("text")).isEqualTo("quote \" and line\nbreak");
    }

    @Test
    void noArgumentIsNoneAndNullIsNull() {
        List<Object> results = inWorld(Map.of("http://one.test/", "<title>One</title>"), "http://one.test/",
                world -> Arrays.asList(
                        world.evaluate("(...args) => args.length"),
                        world.evaluate("(...args) => args.length === 1 && args[0] === null", null),
                        world.evaluate("() => undefined"),
                        world.evaluate("() => new Promise(resolve => setTimeout(() => resolve('later'), 20))")));

        assertThat(results).containsExactly(0, true, null, "later");
    }

    @Test
    void aScriptErrorIsThrownWithItsMessage() {
        inWorld(Map.of("http://one.test/", "<title>One</title>"), "http://one.test/", world -> {
            assertThatThrownBy(() -> world.evaluate("() => { throw new TypeError('the probe broke'); }"))
                    .isInstanceOf(PlaywrightException.class).hasMessageStartingWith("TypeError: the probe broke");
            assertThatThrownBy(() -> world.evaluate("async () => { throw new Error('it broke later'); }"))
                    .isInstanceOf(PlaywrightException.class).hasMessageStartingWith("Error: it broke later");
            assertThatThrownBy(() -> world.evaluate("() => { throw 'not an Error'; }"))
                    .isInstanceOf(PlaywrightException.class).hasMessageContaining("not an Error");
            assertThatThrownBy(() -> world.evaluate("() => window.notInstalled.read()"))
                    .isInstanceOf(PlaywrightException.class).hasMessageStartingWith("TypeError: Cannot read properties of undefined");
            // The world still works after an error.
            assertThat(world.evaluate("() => 1 + 1")).isEqualTo(2);
            return null;
        });
    }

    /** The page's elements are shared; its globals and built-in functions are not, either way. */
    @Test
    void thePageAndTheWorldShareTheDocumentButNotTheirScripts() {
        List<Object> results = withPage(Map.of("http://one.test/", MEDDLING), "http://one.test/", page -> {
            try (ProbeWorld world = ProbeWorld.open(page)) {
                List<Object> seen = Arrays.asList(
                        world.evaluate("() => document.title"),
                        world.evaluate("() => typeof window.mine"),
                        world.evaluate("() => [1, 2].map(n => n * 2)"),
                        world.evaluate("() => { window.probeOnly = 1; document.getElementById('p').dataset.seen = 'yes'; }"));
                return Arrays.asList(seen,
                        page.evaluate("() => typeof window.probeOnly"),
                        page.evaluate("() => document.getElementById('p').dataset.seen"),
                        page.evaluate("() => [1, 2].map(n => n * 2).join()"));
            }
        });

        assertThat(results.getFirst()).isEqualTo(Arrays.asList("Meddling", "undefined", List.of(2, 4), null));
        assertThat(results.get(1)).as("the world's global, from the page").isEqualTo("undefined");
        assertThat(results.get(2)).as("the world's change to an element, from the page").isEqualTo("yes");
        assertThat(results.get(3)).as("the page's own map, as the page changed it").isEqualTo("a lie");
    }

    /** What one world installs stays for its next call; another world starts empty. */
    @Test
    void aWorldKeepsWhatItInstalledAndAnotherStartsEmpty() {
        List<Object> counts = withPage(Map.of("http://one.test/", "<title>One</title>"), "http://one.test/", page -> {
            String count = "() => (window.count = (window.count ?? 0) + 1)";
            try (ProbeWorld first = ProbeWorld.open(page); ProbeWorld second = ProbeWorld.open(page)) {
                return Arrays.asList(first.evaluate(count), first.evaluate(count), second.evaluate(count),
                        page.evaluate("() => typeof window.count"));
            }
        });

        assertThat(counts).containsExactly(1, 2, 1, "undefined");
    }

    /**
     * A navigation or reload ends the world with the old document; the next call gets a new one,
     * also when the page moves to another site, which with every site in a process of its own is
     * another process.
     */
    @ParameterizedTest(name = "site per process: {0}")
    @ValueSource(booleans = {false, true})
    void aNewDocumentGetsANewWorld(boolean sitePerProcess) {
        Map<String, String> pages = Map.of(
                "http://one.test/a", "<title>A</title>",
                "http://one.test/b", "<title>B</title>",
                "http://two.test/", MEDDLING);
        List<Object> seen = open(sitePerProcess, pages, "http://one.test/a", page -> {
            try (ProbeWorld world = ProbeWorld.open(page)) {
                String look = "() => { const before = window.mark; window.mark = 1; return [typeof before, document.title]; }";
                Object first = world.evaluate(look);
                Object again = world.evaluate(look);
                page.navigate("http://one.test/b");
                Object navigated = world.evaluate(look);
                page.reload();
                Object reloaded = world.evaluate(look);
                page.navigate("http://two.test/");
                Object moved = world.evaluate(look);
                Object isolated = world.evaluate("() => [typeof window.mine, [1, 2].map(n => n * 2)]");
                return Arrays.asList(first, again, navigated, reloaded, moved, isolated);
            }
        });

        assertThat(seen).containsExactly(
                List.of("undefined", "A"),
                List.of("number", "A"),
                List.of("undefined", "B"),
                List.of("undefined", "B"),
                List.of("undefined", "Meddling"),
                List.of("undefined", List.of(2, 4)));
    }

    /**
     * A call whose world ends while it runs (the page navigates under it) runs once more in a new
     * world in the new document, as page.evaluate's caller would otherwise have to.
     */
    @Test
    void aCallCutOffByANavigationRunsAgainInTheNewDocument() {
        Map<String, String> pages = Map.of(
                "http://one.test/a", "<title>A</title>",
                "http://one.test/b", "<title>B</title>");
        Object path = inWorld(pages, "http://one.test/a", world -> world.evaluate("async () => {"
                + " if (location.pathname === '/a') { location.href = '/b'; await new Promise(() => {}); }"
                + " return location.pathname; }"));

        assertThat(path).isEqualTo("/b");
    }

    @Test
    void findsTheWorldInAFrameFromTheSameSite() {
        Map<String, String> pages = Map.of(
                "http://one.test/", "<title>Top</title><iframe src=\"/inner\"></iframe><p>Not a frame</p>",
                "http://one.test/inner", MEDDLING.replace("Meddling", "Inner"));
        List<Object> seen = withPage(pages, "http://one.test/", page -> {
            assertThat(RoutedPages.ownProcess(page.frames().get(1))).as("the frame runs in its parent's process").isFalse();
            try (ProbeWorld world = ProbeWorld.open(page)) {
                ProbeWorld inner = world.frame("() => document.querySelector('iframe')", null).orElseThrow();
                return Arrays.asList(
                        inner.evaluate("() => [document.title, typeof window.mine, [1, 2].map(n => n * 2)]"),
                        world.frame("() => document.querySelector('p')", null),
                        world.frame("() => null", null),
                        world.frame("selector => document.querySelector(selector)", "iframe").isPresent());
            }
        });

        assertThat(seen).containsExactly(List.of("Inner", "undefined", List.of(2, 4)), Optional.empty(),
                Optional.empty(), true);
    }

    /**
     * A frame from another site: in Probe's browser it shares its parent's process; with every
     * site in a process of its own it is reached through a DevTools session of its own.
     */
    @ParameterizedTest(name = "site per process: {0}")
    @ValueSource(booleans = {false, true})
    void findsTheWorldInAFrameFromAnotherSite(boolean sitePerProcess) {
        Map<String, String> pages = Map.of(
                "http://one.test/", "<title>Top</title><iframe src=\"http://two.test/inner\"></iframe>",
                "http://two.test/inner", MEDDLING.replace("Meddling", "Other site"));
        Object seen = open(sitePerProcess, pages, "http://one.test/", page -> {
            assertThat(RoutedPages.ownProcess(page.frames().get(1))).as("the frame runs in a process of its own")
                    .isEqualTo(sitePerProcess);
            try (ProbeWorld world = ProbeWorld.open(page)) {
                ProbeWorld inner = world.frame("() => document.querySelector('iframe')", null).orElseThrow();
                return inner.evaluate("() => [document.title, typeof window.mine, [1, 2].map(n => n * 2)]");
            }
        });

        assertThat(seen).isEqualTo(List.of("Other site", "undefined", List.of(2, 4)));
    }

    private static <T> T inWorld(Map<String, String> pages, String url, Function<ProbeWorld, T> work) {
        return withPage(pages, url, page -> {
            try (ProbeWorld world = ProbeWorld.open(page)) {
                return work.apply(world);
            }
        });
    }

    private static <T> T withPage(Map<String, String> pages, String url, Function<Page, T> work) {
        return RoutedPages.withPage(pages, url, work);
    }

    private static <T> T open(boolean sitePerProcess, Map<String, String> pages, String url, Function<Page, T> work) {
        return sitePerProcess
                ? RoutedPages.withPageSitePerProcess(pages, url, work)
                : RoutedPages.withPage(pages, url, work);
    }
}
