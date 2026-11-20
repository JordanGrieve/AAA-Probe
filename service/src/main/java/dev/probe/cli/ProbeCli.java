package dev.probe.cli;

import com.microsoft.playwright.PlaywrightException;
import dev.probe.browser.LoadedPage;
import dev.probe.browser.PageLoader;
import java.io.PrintStream;
import java.net.URI;
import java.net.URISyntaxException;
import java.util.Optional;
import java.util.Set;
import org.springframework.boot.CommandLineRunner;
import org.springframework.boot.ExitCodeGenerator;
import org.springframework.stereotype.Component;

/**
 * The command-line mode of the Probe engine.
 *
 * <p>{@code @Component} makes Spring create this class at startup. Because it implements
 * {@link CommandLineRunner}, Spring calls {@link #run(String...)} with the program's arguments
 * once everything is wired up. {@link ExitCodeGenerator} lets it report an exit code back.
 *
 * <p>For now it loads the page and prints its title. Later steps print findings as JSON.
 */
@Component
public class ProbeCli implements CommandLineRunner, ExitCodeGenerator {

    static final int EXIT_OK = 0;
    /** The URL was fine but the page could not be loaded. */
    static final int EXIT_LOAD_FAILED = 1;
    /** You called me wrongly, following the common Unix convention. */
    static final int EXIT_USAGE = 2;

    static final String USAGE = "Usage: probe <url>   (http, https or file)";

    /** file: lets the CLI audit local builds. The hosted scanner will not accept it. */
    private static final Set<String> ALLOWED_SCHEMES = Set.of("http", "https", "file");

    private final PageLoader pageLoader;
    private int exitCode = EXIT_OK;

    /**
     * Spring sees this constructor needs a PageLoader, finds the PageLoader bean it created,
     * and passes it in. That is constructor injection; no annotation is needed when a class
     * has a single constructor. {@code final} on the field means it can never be reassigned.
     */
    public ProbeCli(PageLoader pageLoader) {
        this.pageLoader = pageLoader;
    }

    @Override
    public void run(String... args) {
        exitCode = execute(args, System.out, System.err);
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
        try {
            LoadedPage page = pageLoader.load(url.get());
            out.println(page.title());
            return EXIT_OK;
        } catch (PlaywrightException e) {
            err.println("Could not load " + args[0] + ": " + cause(e.getMessage()));
            return EXIT_LOAD_FAILED;
        }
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
