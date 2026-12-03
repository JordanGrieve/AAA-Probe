package dev.probe.probes;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.CDPSession;
import com.microsoft.playwright.Frame;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.PlaywrightException;
import com.microsoft.playwright.Route;
import dev.probe.browser.PageLoader;
import java.net.URI;
import java.util.List;
import java.util.Map;
import java.util.function.Function;

/**
 * Pages at made-up addresses on made-up sites (http://one.test/, http://two.test/...), answered
 * by Playwright's routing inside the test, so one page can hold frames from two sites without
 * a server or DNS. Test code shared by the probe tests.
 */
public final class RoutedPages {

    private RoutedPages() {}

    /** Opens {@code url} in Probe's browser, with {@code pages} (address to HTML) answered, and runs {@code work} on it. */
    public static <T> T withPage(Map<String, String> pages, String url, Function<Page, T> work) {
        return new PageLoader().withPage(URI.create("about:blank"), page -> open(page, pages, url, work));
    }

    /**
     * {@link #withPage} with every site in a process of its own, as desktop Chrome runs pages.
     * Playwright's headless Chromium keeps a page's frames in one process unless asked
     * ({@code --site-per-process}), but a scanned page can still be split (a site that asks to
     * be isolated, for one), and then its frames are reached another way.
     */
    public static <T> T withPageSitePerProcess(Map<String, String> pages, String url, Function<Page, T> work) {
        // As PageLoader starts its browser and page, plus the one switch, so the two ways differ
        // only in how frames are split between processes.
        try (Playwright playwright = Playwright.create(new Playwright.CreateOptions()
                        .setEnv(Map.of("PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD", "1")));
                Browser browser = playwright.chromium().launch(new BrowserType.LaunchOptions()
                        .setArgs(List.of("--site-per-process", PageLoader.ACCESSIBILITY_INFO)))) {
            return open(browser.newPage(new Browser.NewPageOptions()
                    .setViewportSize(PageLoader.VIEWPORT_WIDTH, PageLoader.VIEWPORT_HEIGHT)
                    .setColorScheme(PageLoader.COLOR_SCHEME)), pages, url, work);
        }
    }

    /** What Playwright says when asked for a session for a frame that runs in its parent's process. */
    private static final String SHARES_PARENT = "does not have a separate CDP session";

    /**
     * Whether the frame runs in a process of its own: Playwright has a DevTools session for only
     * such a frame. Any other failure is thrown, so a test can't pass on a frame it never reached.
     */
    public static boolean ownProcess(Frame frame) {
        CDPSession session;
        try {
            session = frame.page().context().newCDPSession(frame);
        } catch (PlaywrightException e) {
            if (e.getMessage() != null && e.getMessage().contains(SHARES_PARENT)) {
                return false;
            }
            throw e;
        }
        session.detach();
        return true;
    }

    private static <T> T open(Page page, Map<String, String> pages, String url, Function<Page, T> work) {
        page.route(pages::containsKey, route -> route.fulfill(new Route.FulfillOptions()
                .setContentType("text/html; charset=utf-8").setBody(pages.get(route.request().url()))));
        page.navigate(url);
        return work.apply(page);
    }
}
