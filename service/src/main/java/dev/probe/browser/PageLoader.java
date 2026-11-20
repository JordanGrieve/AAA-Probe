package dev.probe.browser;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import java.net.URI;
import java.util.Map;
import java.util.function.Function;
import org.springframework.stereotype.Component;

/**
 * Opens a URL in headless Chromium and lets the caller work with the loaded page.
 *
 * <p>This is the only class that starts Playwright, so the rest of the engine does not
 * need to know how the browser is launched or shut down.
 */
@Component
public class PageLoader {

    /**
     * Stops Playwright downloading every browser on first use. Chromium is installed
     * explicitly instead (see pom.xml), so a missing browser fails loudly rather than
     * pulling hundreds of megabytes in the middle of a scan.
     */
    private static final Map<String, String> DRIVER_ENV = Map.of("PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD", "1");

    /**
     * Loads the page, waits for its load event, runs {@code work} on it, then shuts the
     * browser down and returns whatever {@code work} returned.
     *
     * <p>{@code <T>} makes this a generic method: T is whatever type {@code work} returns,
     * chosen by the caller, like a TypeScript generic. {@code Function<Page, T>} is a
     * function from Page to T; callers usually pass a lambda such as {@code page -> page.title()}.
     *
     * @throws com.microsoft.playwright.PlaywrightException if the browser cannot start
     *     or the page cannot be loaded (DNS failure, timeout, missing file and so on)
     */
    public <T> T withPage(URI url, Function<Page, T> work) {
        // try-with-resources: anything opened in the parentheses is closed automatically when
        // the block ends, even if an exception is thrown. Here that shuts down Chromium and the
        // Playwright driver process, so no browser is left running. Like a `finally { close() }`.
        try (Playwright playwright = Playwright.create(new Playwright.CreateOptions().setEnv(DRIVER_ENV));
                Browser browser = playwright.chromium().launch()) {
            Page page = browser.newPage();
            page.navigate(url.toString());
            return work.apply(page);
        }
    }

    /** Loads the page and reports its final URL and title. */
    public LoadedPage load(URI url) {
        return withPage(url, page -> new LoadedPage(page.url(), page.title()));
    }
}
