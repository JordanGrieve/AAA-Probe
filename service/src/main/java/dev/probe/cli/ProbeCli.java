package dev.probe.cli;

import java.io.PrintStream;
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
 * <p>For now it only knows its usage line. Step 2 teaches it to open a URL.
 */
@Component
public class ProbeCli implements CommandLineRunner, ExitCodeGenerator {

    /** Exit code for "you called me wrongly", following the common Unix convention. */
    static final int EXIT_USAGE = 2;

    static final String USAGE = "Usage: probe <url>";

    private int exitCode = 0;

    @Override
    public void run(String... args) {
        exitCode = run(args, System.out, System.err);
    }

    @Override
    public int getExitCode() {
        return exitCode;
    }

    /**
     * Does the real work and returns an exit code instead of exiting,
     * so tests can call it and inspect the result without starting Spring.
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
