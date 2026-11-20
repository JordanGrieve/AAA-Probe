package dev.probe.probes;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

/** Reads the JavaScript probes that the build copies from ../probes into the jar. */
public final class ProbeScripts {

    private ProbeScripts() {}

    /**
     * Returns JavaScript that calls the probe in {@code fileName} and returns its result.
     * Each probe file is a single function expression; wrapping it in a call means Playwright
     * evaluates exactly that function, whatever comments surround it.
     */
    public static String call(String fileName) {
        return "() => (\n" + load(fileName) + "\n)()";
    }

    static String load(String fileName) {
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
