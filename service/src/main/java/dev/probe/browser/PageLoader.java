package dev.probe.browser;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import java.net.URI;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Opens a URL in headless Chromium and reports what loaded.
 *
 * <p>This is the only class that talks to Playwright directly, so the rest of the engine
 * does not depend on it.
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
     * Loads the page and waits for its load event.
     *
     * @throws com.microsoft.playwright.PlaywrightException if the browser cannot start
     *     or the page cannot be loaded (DNS failure, timeout, missing file and so on)
     */
    public LoadedPage load(URI url) {
        // try-with-resources: anything opened in the parentheses is closed automatically when
        // the block ends, even if an exception is thrown. Here that shuts down Chromium and the
        // Playwright driver process, so no browser is left running. Like a `finally { close() }`.
        try (Playwright playwright = Playwright.create(new Playwright.CreateOptions().setEnv(DRIVER_ENV));
                Browser browser = playwright.chromium().launch()) {
            Page page = browser.newPage();
            page.navigate(url.toString());
            return new LoadedPage(page.url(), page.title());
        }
    }
}
