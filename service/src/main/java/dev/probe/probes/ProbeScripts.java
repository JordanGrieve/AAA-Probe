package dev.probe.probes;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;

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
     *
     * @param sha512 the file's pinned SHA-512, in lower-case hex
     * @throws IllegalStateException when the file's bytes don't have that hash
     */
    public static String vendored(String relativePath, String sha512) {
        String path = "probes/vendor/" + relativePath;
        return verified(path, bytes(path), sha512);
    }

    /**
     * The bytes as text, if their SHA-512 is the pinned one. Fails closed: a vendored file that
     * differs (an edit, a bad merge, a swapped jar entry) never reaches a page.
     */
    static String verified(String path, byte[] bytes, String sha512) {
        String actual;
        try {
            actual = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-512").digest(bytes));
        } catch (NoSuchAlgorithmException e) {
            // Every Java platform must provide SHA-512, so this would be a broken runtime.
            throw new IllegalStateException("This Java has no SHA-512, so " + path + " can't be checked", e);
        }
        if (!actual.equals(sha512)) {
            throw new IllegalStateException(path + " is not the pinned file, so it will not run: its SHA-512 is "
                    + actual + ", the pinned SHA-512 is " + sha512 + ". Restore the vendored file, or, for a"
                    + " deliberate upgrade, change the pin with it.");
        }
        return new String(bytes, StandardCharsets.UTF_8);
    }

    private static String load(String fileName) {
        return new String(bytes("probes/" + fileName), StandardCharsets.UTF_8);
    }

    private static byte[] bytes(String path) {
        // The class loader finds files on the classpath, i.e. inside the jar or target/classes.
        try (InputStream in = ProbeScripts.class.getClassLoader().getResourceAsStream(path)) {
            if (in == null) {
                throw new IllegalStateException("Probe script missing from the classpath: " + path);
            }
            return in.readAllBytes();
        } catch (IOException e) {
            // IOException is a "checked" exception: Java forces callers to handle or declare it.
            // Wrapping it in an unchecked one lets it propagate like an ordinary error.
            throw new UncheckedIOException(e);
        }
    }
}
