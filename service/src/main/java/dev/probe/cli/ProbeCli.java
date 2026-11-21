package dev.probe.cli;

import com.microsoft.playwright.PlaywrightException;
import dev.probe.audit.AuditReport;
import dev.probe.audit.PageAudit;
import dev.probe.browser.PageLoader;
import java.io.OutputStream;
import java.io.PrintStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.CommandLineRunner;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * The command-line mode of the Probe engine: {@code probe <url>} audits one page and prints
 * the report as JSON on stdout. Errors go to stderr, so stdout is always valid JSON or empty.
 * {@code --screenshot FILE} also writes the evidence screenshot there, which the report names.
 *
 * <p>{@code @Component} makes Spring create this class at startup. Because it implements
 * {@link CommandLineRunner}, Spring calls {@link #run(String...)} with the program's arguments
 * once everything is wired up. {@link ExitCodeGenerator} lets it report an exit code back.
 */
@Component
public class ProbeCli implements CommandLineRunner, ExitCodeGenerator {

    /** The audit ran. A single-page audit never fails on findings; {@code probe summary} decides that. */
    static final int EXIT_OK = 0;
    /** The URL was fine but the page could not be loaded. */
    static final int EXIT_LOAD_FAILED = 1;
    /** You called me wrongly, following the common Unix convention. */
    static final int EXIT_USAGE = 2;
    /** The audit ran past its deadline (property probe.timeout) and was stopped. */
    static final int EXIT_TIMEOUT = 3;
    /** {@code probe summary} found failures at the --fail-on level. */
    static final int EXIT_FINDINGS = 4;

    static final String USAGE = "Usage: probe <url> [--screenshot FILE]   (http, https or file; FILE is written as JPEG)\n"
            + "       probe summary [--fail-on AAA|AA|never] [--github-output FILE] <folder>";

    /** file: lets the CLI audit local builds. The hosted scanner will not accept it. */
    private static final Set<String> ALLOWED_SCHEMES = Set.of("http", "https", "file");

    private final PageLoader pageLoader;
    private final PageAudit audit;
    private final JsonMapper json;
    private final SummaryCommand summary;
    private final Duration timeout;
    /** What happens at the deadline. Kills the browser and ends the process; tests swap it. */
    private final Consumer<PrintStream> onTimeout;
    private int exitCode = EXIT_OK;

    /**
     * Spring sees what this constructor needs, finds the beans it created of those types, and
     * passes them in. That is constructor injection; no annotation is needed when a class has
     * a single constructor. {@code final} on the fields means they can never be reassigned.
     *
     * <p>{@code @Value} injects a configuration property instead of a bean. Spring converts
     * text such as "120s" or "2m" into a {@link Duration}. Set it with
     * {@code java -Dprobe.timeout=60s -jar ...} or in application.properties.
     *
     * <p>With two constructors Spring can no longer guess, so {@code @Autowired} marks the one
     * it should use. The other is for tests.
     */
    @Autowired
    public ProbeCli(
            PageLoader pageLoader,
            PageAudit audit,
            JsonMapper json,
            @Value("${probe.timeout}") Duration timeout) {
        this(pageLoader, audit, json, timeout, null);
    }

    /** @param onTimeout what to do at the deadline; null for the real action, which ends the process */
    ProbeCli(PageLoader pageLoader, PageAudit audit, JsonMapper json, Duration timeout, Consumer<PrintStream> onTimeout) {
        this.pageLoader = pageLoader;
        this.audit = audit;
        this.json = json;
        this.summary = new SummaryCommand(json);
        this.timeout = timeout;
        this.onTimeout = onTimeout != null ? onTimeout : this::stopAfterTimeout;
    }

    @Override
    public void run(String... args) {
        exitCode = execute(args, utf8(System.out), utf8(System.err));
    }

    /**
     * JSON must be UTF-8, but System.out encodes text in the platform's console code page
     * (cp1252 on many Windows machines), which turns "…" into a byte no JSON parser accepts.
     * Wrapping it in a PrintStream with an explicit charset encodes the text as UTF-8 first;
     * System.out then passes those bytes through untouched.
     */
    static PrintStream utf8(OutputStream out) {
        return new PrintStream(out, true, StandardCharsets.UTF_8);
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }

    /** Does the real work and returns an exit code, so tests can call it with their own streams. */
    int execute(String[] args, PrintStream out, PrintStream err) {
        if (args.length > 0 && args[0].equals(SummaryCommand.NAME)) {
            return summary.execute(List.of(args).subList(1, args.length), out, err);
        }
        Optional<AuditArgs> parsed = AuditArgs.parse(args, err);
        if (parsed.isEmpty()) {
            err.println(USAGE);
            return EXIT_USAGE;
        }
        String rawUrl = parsed.get().url();
        Path screenshot = parsed.get().screenshot();
        Optional<URI> url = parseUrl(rawUrl);
        if (url.isEmpty()) {
            err.println("Not an http, https or file URL: " + rawUrl);
            err.println(USAGE);
            return EXIT_USAGE;
        }
        AuditReport report;
        // HANDOFF §9: "Hard per-audit timeout, then kill the browser."
        // The watchdog is declared before the try so the catch can still ask it whether it fired.
        Watchdog watchdog = new Watchdog(timeout, () -> onTimeout.accept(err));
        try (watchdog) {
            report = pageLoader.withPage(url.get(), page -> audit.run(page, url.get(), screenshot));
        } catch (PlaywrightException e) {
            if (watchdog.expired()) {
                // Killing the browser at the deadline makes Playwright throw here, racing the
                // watchdog's own exit. It is a timeout, not a page that failed to load, and the
                // watchdog has already said so on stderr.
                return EXIT_TIMEOUT;
            }
            err.println("Could not load " + rawUrl + ": " + cause(e.getMessage()));
            return EXIT_LOAD_FAILED;
        }
        out.println(json.writerWithDefaultPrettyPrinter().writeValueAsString(report));
        return EXIT_OK;
    }

    /** How long to wait for the killed driver and browser processes to be gone. */
    private static final Duration KILL_WAIT = Duration.ofSeconds(5);

    /**
     * Kills the browser, then ends the process.
     *
     * <p>{@link ProcessHandle} is Java's view of operating-system processes. Our descendants are
     * the Playwright driver and every Chromium process it started; they are killed explicitly
     * rather than left to notice that we have gone. {@code halt} then stops the JVM at once,
     * without running shutdown hooks that could themselves wait on the stuck browser.
     */
    private void stopAfterTimeout(PrintStream err) {
        err.println("Audit stopped after " + timeout.toSeconds() + "s (probe.timeout). "
                + "The page may be blocking its main thread.");
        err.flush();
        List<ProcessHandle> browser = ProcessHandle.current().descendants().toList();
        browser.forEach(ProcessHandle::destroyForcibly);
        for (ProcessHandle process : browser) {
            try {
                process.onExit().get(KILL_WAIT.toMillis(), TimeUnit.MILLISECONDS);
            } catch (Exception stillRunning) {
                // Nothing more can be done from here; the exit code still reports the timeout.
            }
        }
        Runtime.getRuntime().halt(EXIT_TIMEOUT);
    }

    /**
     * Returns the URL if it is absolute and uses an allowed scheme, otherwise empty.
     * {@code Optional} is Java's way of saying "maybe a value", instead of returning null.
     */
    static Optional<URI> parseUrl(String raw) {
        try {
            URI uri = new URI(raw);
            String scheme = uri.getScheme();
            if (scheme == null || !ALLOWED_SCHEMES.contains(scheme.toLowerCase())) {
                return Optional.empty();
            }
            return Optional.of(uri);
        } catch (URISyntaxException e) {
            return Optional.empty();
        }
    }

    /**
     * The arguments of a single-page audit: one URL, and optionally where to write the evidence
     * screenshot. Options may come before or after the URL.
     *
     * @param screenshot the JPEG to write, or null for no screenshot
     */
    record AuditArgs(String url, Path screenshot) {

        static final String SCREENSHOT = "--screenshot";

        /** Empty, after saying what is wrong where the usage line alone would not, on a bad call. */
        static Optional<AuditArgs> parse(String[] args, PrintStream err) {
            String url = null;
            Path screenshot = null;
            for (int i = 0; i < args.length; i++) {
                String arg = args[i];
                if (arg.equals(SCREENSHOT)) {
                    if (screenshot != null) {
                        err.println(SCREENSHOT + " was given twice");
                        return Optional.empty();
                    }
                    if (i + 1 >= args.length || args[i + 1].isBlank() || args[i + 1].startsWith("--")) {
                        err.println(SCREENSHOT + " needs a file name");
                        return Optional.empty();
                    }
                    screenshot = Path.of(args[++i]);
                    if (Files.isDirectory(screenshot)) {
                        err.println(SCREENSHOT + " needs a file, not a folder: " + screenshot);
                        return Optional.empty();
                    }
                } else if (arg.startsWith("--") || url != null) {
                    err.println("Unexpected argument: " + arg);
                    return Optional.empty();
                } else {
                    url = arg;
                }
            }
            return url == null ? Optional.empty() : Optional.of(new AuditArgs(url, screenshot));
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
    static String cause(String message) {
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
