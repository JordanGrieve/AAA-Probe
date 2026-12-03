package dev.probe.probes;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/**
 * Reads the JavaScript probes that the build copies from ../probes into the jar, and builds
 * the snippets that install and call them in a page. Run them with {@link ProbeWorld}, never
 * page.evaluate: there the page's own scripts could see them, replace them, or change what
 * they measure with.
 *
 * <p>Each probe file is a single function expression returning that probe's API. It is
 * installed once per world under a global Symbol key, so later calls can reach it without
 * re-sending the script. Its one argument is what probes/shared.js returns: the helpers
 * every probe shares (selectorFor, htmlOf, isShown), run in the same script, so in the same
 * world as the probe and never in the page's.
 */
public final class ProbeScripts {

    /** The helpers every probe shares, a function expression returning them. */
    static final String SHARED_FILE = "shared.js";

    private ProbeScripts() {}

    /**
     * JavaScript that runs the probe file, with the shared helpers, and stores its API under
     * {@code Symbol.for(key)}, unless it is already installed: a second install would lose state
     * the probe keeps between calls, such as the styles it must restore.
     *
     * <p>Each file is the right-hand side of a declaration, so it may end with a semicolon
     * (Prettier writes one) or not.
     */
    public static String installer(String fileName, String key) {
        return "() => {\n"
                + "const makeShared =\n" + load(SHARED_FILE) + "\n;\n"
                + "const makeProbe =\n" + load(fileName) + "\n;\n"
                + "window[Symbol.for('" + key + "')] ??= makeProbe(makeShared());\n"
                + "}";
    }

    /** JavaScript that calls one method of an installed probe, passing Playwright's argument through. */
    public static String method(String key, String methodName) {
        return "arg => window[Symbol.for('" + key + "')]." + methodName + "(arg)";
    }

    /**
     * A third-party script exactly as vendored under probes/vendor/, for scripts that install
     * themselves (axe-core sets window.axe, which in a {@link ProbeWorld} is that world's window)
     * rather than returning an API like Probe's own.
     */
    public static String vendored(String relativePath) {
        return load("vendor/" + relativePath);
    }

    private static String load(String fileName) {
        String path = "probes/" + fileName;
        // The class loader finds files on the classpath, i.e. inside the jar or target/classes.
        try (InputStream in = ProbeScripts.class.getClassLoader().getResourceAsStream(path)) {
            if (in == null) {
                throw new IllegalStateException("Probe script missing from the classpath: " + path);
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            // IOException is a "checked" exception: Java forces callers to handle or declare it.
            // Wrapping it in an unchecked one lets it propagate like an ordinary error.
            throw new UncheckedIOException(e);
        }
    }
}
