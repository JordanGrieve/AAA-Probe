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
        try (Playwright playwright = Playwright.create();
                Browser browser = playwright.chromium().launch(new BrowserType.LaunchOptions()
                        .setArgs(List.of("--site-per-process", PageLoader.ACCESSIBILITY_INFO)))) {
            return open(browser.newPage(), pages, url, work);
        }
    }

    /** Whether the frame runs in a process of its own: Playwright has a DevTools session for only such a frame. */
    public static boolean ownProcess(Frame frame) {
        try {
            CDPSession session = frame.page().context().newCDPSession(frame);
            session.detach();
            return true;
        } catch (PlaywrightException e) {
            return false;
        }
    }

    private static <T> T open(Page page, Map<String, String> pages, String url, Function<Page, T> work) {
        page.route(pages::containsKey, route -> route.fulfill(new Route.FulfillOptions()
                .setContentType("text/html; charset=utf-8").setBody(pages.get(route.request().url()))));
        page.navigate(url);
        return work.apply(page);
    }
}
