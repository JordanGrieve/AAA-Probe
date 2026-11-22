package dev.probe.browser;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.BrowserContext;
import com.microsoft.playwright.BrowserType;
import com.microsoft.playwright.Dialog;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.PlaywrightException;
import com.microsoft.playwright.options.ColorScheme;
import com.microsoft.playwright.options.ServiceWorkerPolicy;
import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Opens a URL in headless Chromium and lets the caller work with the loaded page.
 *
 * <p>This is the only class that starts Playwright, so the rest of the engine does not
 * need to know how the browser is launched or shut down.
 */
@Component
public class PageLoader {

    public static final int VIEWPORT_WIDTH = 1280;
    public static final int VIEWPORT_HEIGHT = 720;
    /**
     * Set when the page is created, so it applies before first paint. The brief: "Set the theme
     * before first paint. Never flip it at runtime."
     */
    public static final ColorScheme COLOR_SCHEME = ColorScheme.LIGHT;
    public static final String WAITED_FOR = "load event";

    /**
     * Stops Playwright downloading every browser on first use. Chromium is installed
     * explicitly instead (see pom.xml), so a missing browser fails loudly rather than
     * pulling hundreds of megabytes in the middle of a scan.
     */
    private static final Map<String, String> DRIVER_ENV = Map.of("PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD", "1");

    /**
     * Held while a Playwright driver starts, so the processes that appear during that time are
     * that driver's (see {@link #startDriver()}). A plain object used only as a lock.
     */
    private static final Object DRIVER_START = new Object();

    /** Where {@link #withPage(URI, Duration, Consumer, Function)} has got to, for progress reports. */
    public enum Stage { STARTING_BROWSER, LOADING_PAGE, MEASURING }

    /** The deadline passed and the browser was killed. */
    public static final class TimeoutException extends RuntimeException {
        private static final long serialVersionUID = 1L;

        TimeoutException(Duration limit, Throwable cause) {
            super("Stopped after " + limit.toSeconds() + "s", cause);
        }
    }

    /**
     * What a hosted scan may load.
     *
     * @param maxRedirects redirects followed for the page itself, and for each other request
     * @param maxResponseBytes the largest single answer, by its declared Content-Length
     * @param maxTotalBytes all the page's answers together, by their declared Content-Length.
     *     Answers that do not declare a length (streamed ones) are not counted.
     */
    public record Limits(int maxRedirects, long maxResponseBytes, long maxTotalBytes) {
        public static final Limits DEFAULT = new Limits(10, 25L * 1024 * 1024, 100L * 1024 * 1024);
    }

    /**
     * The gate refused the page itself, or an address it redirected to. The hosted audit fails
     * as {@code blocked-address} when {@link RequestGate.Refusal#blockedAddress()} is true.
     */
    public static final class BlockedException extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final transient RequestGate.Refusal refusal;

        BlockedException(RequestGate.Refusal refusal) {
            super(refusal.message());
            this.refusal = refusal;
        }

        public RequestGate.Refusal refusal() {
            return refusal;
        }
    }

    /**
     * Chromium switches for hosted scans. WebRTC can send UDP packets (STUN, ICE) to any address
     * a page names, and no request interception sees them; with this policy and no proxy it
     * sends none.
     */
    private static final List<String> HOSTED_ARGS = List.of("--force-webrtc-ip-handling-policy=disable_non_proxied_udp");

    private static final Logger log = LoggerFactory.getLogger(PageLoader.class);

    private final Limits limits;
    private final List<String> hostedArgs;

    /** The real one. {@code @Autowired} marks this as the constructor Spring uses. */
    @Autowired
    public PageLoader() {
        this(Limits.DEFAULT);
    }

    public PageLoader(Limits limits) {
        this(limits, List.of());
    }

    /**
     * With extra Chromium switches added for hosted scans. For tests only: Chromium's own Local
     * Network Access checks also stop some requests from a public page to a private address
     * (WebSockets, for one), so a test switches them off to see that Probe's checks stop them
     * on their own. Spring never calls this constructor and no setting reaches it.
     */
    public PageLoader(Limits limits, List<String> extraChromiumArgs) {
        this.limits = limits;
        this.hostedArgs = new ArrayList<>(HOSTED_ARGS);
        this.hostedArgs.addAll(extraChromiumArgs);
    }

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
            Page page = newPage(browser);
            page.navigate(url.toString());
            return work.apply(page);
        }
    }

    /**
     * {@link #withPage(URI, Function)} for the hosted worker: every request the page makes is
     * checked by {@code gate}, and the browser is killed at a hard deadline. HANDOFF §9: "Hard
     * per-audit timeout, then kill the browser" and "Never follow redirects into a private
     * address."
     *
     * <p>At the deadline the watchdog thread kills this call's Playwright driver and every
     * process under it (Chromium). Whatever Playwright call the page was stuck in then fails,
     * and this method throws {@link TimeoutException}. Other browsers in the same JVM are left
     * alone, which is why the CLI's "kill everything and halt" is not used here.
     *
     * <p>What the page may do (see {@link RequestFilter} for how requests are checked):
     * <ul>
     *   <li>every http(s) request, redirect hop and WebSocket goes through {@code gate}; a
     *       refused request fails in the page like a network error, and is logged;</li>
     *   <li>service workers are blocked: their requests would bypass the checks;</li>
     *   <li>downloads are refused, dialogs (alert, confirm, prompt, beforeunload) dismissed and
     *       popups closed;</li>
     *   <li>WebRTC may not send UDP, which would reach any address without a request to check;</li>
     *   <li>at most {@link Limits#maxRedirects()} redirects, and the size limits in {@link Limits}.</li>
     * </ul>
     *
     * @param progress told each time the work moves on, on the calling thread
     * @throws BlockedException if the gate refused the page itself or a redirect of it
     * @throws TimeoutException if {@code limit} passed
     * @throws PlaywrightException if the browser cannot start or the page cannot be loaded
     */
    public <T> T withPage(URI url, Duration limit, RequestGate gate, Consumer<Stage> progress, Function<Page, T> work) {
        progress.accept(Stage.STARTING_BROWSER);
        Driver driver = startDriver();
        Watchdog watchdog = new Watchdog(limit, driver::kill);
        // Closed in reverse order: the browser, then the driver, then the watchdog, so the
        // deadline also covers a browser that will not close.
        try (watchdog; Playwright playwright = driver.playwright();
                Browser browser = playwright.chromium().launch(new BrowserType.LaunchOptions().setArgs(hostedArgs))) {
            BrowserContext context = browser.newContext(new Browser.NewContextOptions()
                    .setViewportSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT)
                    .setColorScheme(COLOR_SCHEME)
                    .setServiceWorkers(ServiceWorkerPolicy.BLOCK)
                    .setAcceptDownloads(false));
            Page page = context.newPage();
            RequestFilter filter = new RequestFilter(gate, limits);
            filter.install(context, page);
            // Registered after the page exists, so it never sees (and closes) the page itself.
            context.onPage(Page::close);
            context.onDialog(Dialog::dismiss);
            try {
                progress.accept(Stage.LOADING_PAGE);
                load(page, url, filter);
                progress.accept(Stage.MEASURING);
                return work.apply(page);
            } finally {
                List<String> refused = filter.refused();
                if (!refused.isEmpty()) {
                    log.info("Refused {} request(s) from {}, for example {}", refused.size(), url,
                            refused.subList(0, Math.min(3, refused.size())));
                }
            }
        } catch (PlaywrightException e) {
            if (watchdog.expired()) {
                throw new TimeoutException(limit, e);
            }
            throw e;
        }
    }

    /**
     * Navigates to the page, following its redirects one at a time so that each new address
     * is checked and becomes the page's own URL. {@link RequestFilter} stops the request when
     * the answer is a redirect and says where to; this loop goes there.
     */
    private void load(Page page, URI url, RequestFilter filter) {
        String target = url.toString();
        for (int hop = 0; ; hop++) {
            filter.startNavigation();
            PlaywrightException failure = null;
            try {
                page.navigate(target);
            } catch (PlaywrightException e) {
                failure = e;
            }
            // A switch on a sealed interface: Java checks that every kind of outcome is handled.
            switch (filter.outcome()) {
                case null -> {
                    if (failure != null) {
                        throw failure;
                    }
                    return;
                }
                case RequestFilter.Refused refused -> throw new BlockedException(refused.refusal());
                case RequestFilter.Failed failed -> throw new PlaywrightException(failed.message(), failure);
                case RequestFilter.Redirected redirected -> {
                    if (hop >= limits.maxRedirects()) {
                        throw new PlaywrightException("the page redirected more than " + limits.maxRedirects() + " times");
                    }
                    target = redirected.location();
                }
            }
        }
    }

    private static Page newPage(Browser browser) {
        return browser.newPage(new Browser.NewPageOptions()
                .setViewportSize(VIEWPORT_WIDTH, VIEWPORT_HEIGHT)
                .setColorScheme(COLOR_SCHEME));
    }

    /** A started Playwright and the operating-system processes it started (its driver). */
    private record Driver(Playwright playwright, List<ProcessHandle> processes) {

        /**
         * Kills the driver and everything under it, deepest first. On Windows a child is not
         * killed with its parent, so each one is named. Runs on the watchdog thread: it only
         * touches processes, never a Playwright object, which must stay on its own thread.
         */
        void kill() {
            for (ProcessHandle process : processes) {
                process.descendants().forEach(ProcessHandle::destroyForcibly);
                process.destroyForcibly();
            }
        }
    }

    /**
     * Starts Playwright and works out which processes are its driver: the JVM's children that
     * appeared while it started. Playwright does not say, so this compares before and after,
     * under a lock so that two audits starting at once cannot take each other's driver.
     * {@link ProcessHandle} is Java's view of an operating-system process.
     */
    private static Driver startDriver() {
        synchronized (DRIVER_START) {
            Set<Long> before = ProcessHandle.current().children().map(ProcessHandle::pid).collect(Collectors.toSet());
            Playwright playwright = Playwright.create(new Playwright.CreateOptions().setEnv(DRIVER_ENV));
            List<ProcessHandle> started = ProcessHandle.current().children().filter(p -> !before.contains(p.pid())).toList();
            return new Driver(playwright, started);
        }
    }

    private static final String MESSAGE_PREFIX = "message='";

    /**
     * Pulls the useful line out of a Playwright error. They look like
     * <pre>
     * Error {
     *   message='net::ERR_NAME_NOT_RESOLVED at https://no-such-host.invalid/
     *   name='Error
     *   stack='...
     * </pre>
     * Falls back to the first non-blank line for errors in any other shape.
     */
    public static String cause(String message) {
        if (message == null || message.isBlank()) {
            return "unknown error";
        }
        return message.lines()
                .map(String::strip)
                .filter(line -> line.startsWith(MESSAGE_PREFIX))
                .map(line -> line.substring(MESSAGE_PREFIX.length()))
                .findFirst()
                .orElseGet(() -> message.lines().map(String::strip).filter(line -> !line.isEmpty()).findFirst().orElseThrow());
    }
}
