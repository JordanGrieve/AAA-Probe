package dev.probe.cli;

import com.microsoft.playwright.PlaywrightException;
import dev.probe.audit.AuditReport;
import dev.probe.audit.ContrastAudit;
import dev.probe.browser.PageLoader;
import java.io.OutputStream;
import java.io.PrintStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.nio.charset.StandardCharsets;
import java.util.Optional;
import java.util.Set;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * The command-line mode of the Probe engine: {@code probe <url>} audits one page and prints
 * the report as JSON on stdout. Errors go to stderr, so stdout is always valid JSON or empty.
 *
 * <p>{@code @Component} makes Spring create this class at startup. Because it implements
 * {@link CommandLineRunner}, Spring calls {@link #run(String...)} with the program's arguments
 * once everything is wired up. {@link ExitCodeGenerator} lets it report an exit code back.
 */
@Component
public class ProbeCli implements CommandLineRunner, ExitCodeGenerator {

    /** The audit ran. Findings do not change the exit code yet; CI gating comes with the GitHub Action. */
    static final int EXIT_OK = 0;
    /** The URL was fine but the page could not be loaded. */
    static final int EXIT_LOAD_FAILED = 1;
    /** You called me wrongly, following the common Unix convention. */
    static final int EXIT_USAGE = 2;

    static final String USAGE = "Usage: probe <url>   (http, https or file)";

    /** file: lets the CLI audit local builds. The hosted scanner will not accept it. */
    private static final Set<String> ALLOWED_SCHEMES = Set.of("http", "https", "file");

    private final PageLoader pageLoader;
    private final ContrastAudit audit;
    private final JsonMapper json;
    private int exitCode = EXIT_OK;

    /**
     * Spring sees what this constructor needs, finds the beans it created of those types, and
     * passes them in. That is constructor injection; no annotation is needed when a class has
     * a single constructor. {@code final} on the fields means they can never be reassigned.
     */
    public ProbeCli(PageLoader pageLoader, ContrastAudit audit, JsonMapper json) {
        this.pageLoader = pageLoader;
        this.audit = audit;
        this.json = json;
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
        if (args.length != 1) {
            err.println(USAGE);
            return EXIT_USAGE;
        }
        Optional<URI> url = parseUrl(args[0]);
        if (url.isEmpty()) {
            err.println("Not an http, https or file URL: " + args[0]);
            err.println(USAGE);
            return EXIT_USAGE;
        }
        AuditReport report;
        try {
            report = pageLoader.withPage(url.get(), page -> audit.run(page, url.get()));
        } catch (PlaywrightException e) {
            err.println("Could not load " + args[0] + ": " + cause(e.getMessage()));
            return EXIT_LOAD_FAILED;
        }
        out.println(json.writerWithDefaultPrettyPrinter().writeValueAsString(report));
        return EXIT_OK;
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
