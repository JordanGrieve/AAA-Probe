package dev.probe.browser;

import com.microsoft.playwright.Browser;
import com.microsoft.playwright.Page;
import com.microsoft.playwright.Playwright;
import com.microsoft.playwright.PlaywrightException;
import com.microsoft.playwright.options.ColorScheme;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;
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
     * {@link #withPage(URI, Function)} with a hard deadline that kills this browser only, for a
     * process that runs one audit after another (the hosted worker). HANDOFF §9: "Hard per-audit
     * timeout, then kill the browser."
     *
     * <p>At the deadline the watchdog thread kills this call's Playwright driver and every
     * process under it (Chromium). Whatever Playwright call the page was stuck in then fails,
     * and this method throws {@link TimeoutException}. Other browsers in the same JVM are left
     * alone, which is why the CLI's "kill everything and halt" is not used here.
     *
     * @param progress told each time the work moves on, on the calling thread
     * @throws TimeoutException if {@code limit} passed
     * @throws PlaywrightException if the browser cannot start or the page cannot be loaded
     */
    public <T> T withPage(URI url, Duration limit, Consumer<Stage> progress, Function<Page, T> work) {
        progress.accept(Stage.STARTING_BROWSER);
        Driver driver = startDriver();
        Watchdog watchdog = new Watchdog(limit, driver::kill);
        // Closed in reverse order: the browser, then the driver, then the watchdog, so the
        // deadline also covers a browser that will not close.
        try (watchdog; Playwright playwright = driver.playwright(); Browser browser = playwright.chromium().launch()) {
            Page page = newPage(browser);
            progress.accept(Stage.LOADING_PAGE);
            page.navigate(url.toString());
            progress.accept(Stage.MEASURING);
            return work.apply(page);
        } catch (PlaywrightException e) {
            if (watchdog.expired()) {
                throw new TimeoutException(limit, e);
            }
            throw e;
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
