package dev.probe.cli;

import java.io.PrintStream;

/**
 * Command-line entry point for the Probe engine.
 *
 * <p>For now it only knows its usage line. Step 2 teaches it to open a URL.
 */
public final class ProbeCli {

    /** Exit code for "you called me wrongly", following the common Unix convention. */
    static final int EXIT_USAGE = 2;

    static final String USAGE = "Usage: probe <url>";

    private ProbeCli() {
        // Not meant to be instantiated: everything here is static.
    }

    /** The JVM calls this when the program starts, like a script's top level in Node. */
    public static void main(String[] args) {
        System.exit(run(args, System.out, System.err));
    }

    /**
     * Does the real work and returns an exit code instead of calling System.exit,
     * so tests can call it and inspect the result.
     */
    static int run(String[] args, PrintStream out, PrintStream err) {
        if (args.length != 1) {
            err.println(USAGE);
            return EXIT_USAGE;
        }
        out.println("Not implemented yet: would audit " + args[0]);
        return 0;
    }
}
