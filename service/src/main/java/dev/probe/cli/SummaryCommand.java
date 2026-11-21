package dev.probe.cli;

import dev.probe.summary.FailOn;
import dev.probe.summary.MarkdownSummary;
import dev.probe.summary.PageOutcome;
import dev.probe.summary.ResultsFolder;
import dev.probe.summary.Totals;
import java.io.IOException;
import java.io.PrintStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.util.List;
import java.util.Optional;
import tools.jackson.databind.json.JsonMapper;

/**
 * {@code probe summary [--fail-on AAA|AA|never] [--github-output FILE] <folder>}
 *
 * <p>Reads the results folder the GitHub Action filled (see {@link ResultsFolder}), prints a
 * Markdown summary on stdout and returns the exit code that decides the job:
 * <ul>
 *   <li>{@link ProbeCli#EXIT_LOAD_FAILED} if any page could not be scanned</li>
 *   <li>otherwise {@link ProbeCli#EXIT_FINDINGS} if any failed finding is at the fail-on level</li>
 *   <li>otherwise {@link ProbeCli#EXIT_OK}</li>
 * </ul>
 * A page that could not be scanned fails the job even with {@code --fail-on never}: a scan
 * that did not happen must not look like one that found nothing.
 */
final class SummaryCommand {

    static final String NAME = "summary";
    static final String USAGE = "Usage: probe summary [--fail-on AAA|AA|never] [--github-output FILE] <folder>";

    private final JsonMapper json;

    SummaryCommand(JsonMapper json) {
        this.json = json;
    }

    /** @param args the arguments after "summary" */
    int execute(List<String> args, PrintStream out, PrintStream err) {
        Optional<Options> parsed = Options.parse(args, err);
        if (parsed.isEmpty()) {
            err.println(USAGE);
            return ProbeCli.EXIT_USAGE;
        }
        Options options = parsed.get();
        if (!Files.isDirectory(options.folder())) {
            err.println("Not a folder: " + options.folder());
            return ProbeCli.EXIT_USAGE;
        }

        List<PageOutcome> pages = ResultsFolder.read(options.folder(), json);
        if (pages.isEmpty()) {
            err.println("No pages in " + options.folder() + ". Each page needs a page-NNN.url file.");
            return ProbeCli.EXIT_USAGE;
        }
        Totals totals = Totals.of(pages, options.failOn());
        out.print(MarkdownSummary.render(pages, options.failOn()));
        if (options.githubOutput() != null) {
            writeGithubOutput(options.githubOutput(), totals);
        }

        if (totals.unscanned() > 0) {
            return ProbeCli.EXIT_LOAD_FAILED;
        }
        return totals.failing() > 0 ? ProbeCli.EXIT_FINDINGS : ProbeCli.EXIT_OK;
    }

    /**
     * GitHub reads a step's outputs from the file named in $GITHUB_OUTPUT, one name=value per
     * line. It is appended to, because earlier commands in the same step may have written to it.
     */
    private static void writeGithubOutput(Path file, Totals totals) {
        String lines = "pages=" + totals.pages() + "\n"
                + "unscanned=" + totals.unscanned() + "\n"
                + "failed=" + totals.failed() + "\n"
                + "failing=" + totals.failing() + "\n"
                + "needs-human=" + totals.needsHuman() + "\n"
                + "not-tested=" + totals.notTested() + "\n"
                + "exempt=" + totals.exempt() + "\n";
        try {
            Files.writeString(file, lines, StandardCharsets.UTF_8, StandardOpenOption.CREATE, StandardOpenOption.APPEND);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot write " + file, e);
        }
    }

    record Options(FailOn failOn, Path githubOutput, Path folder) {

        static Optional<Options> parse(List<String> args, PrintStream err) {
            FailOn failOn = FailOn.AAA;
            Path githubOutput = null;
            Path folder = null;
            for (int i = 0; i < args.size(); i++) {
                String arg = args.get(i);
                switch (arg) {
                    case "--fail-on" -> {
                        if (i + 1 >= args.size()) {
                            return Optional.empty();
                        }
                        String value = args.get(++i);
                        Optional<FailOn> level = FailOn.parse(value);
                        if (level.isEmpty()) {
                            err.println("--fail-on must be AAA, AA or never, not: " + value);
                            return Optional.empty();
                        }
                        failOn = level.get();
                    }
                    case "--github-output" -> {
                        if (i + 1 >= args.size()) {
                            return Optional.empty();
                        }
                        githubOutput = Path.of(args.get(++i));
                    }
                    default -> {
                        if (arg.startsWith("--") || folder != null) {
                            err.println("Unexpected argument: " + arg);
                            return Optional.empty();
                        }
                        folder = Path.of(arg);
                    }
                }
            }
            return folder == null ? Optional.empty() : Optional.of(new Options(failOn, githubOutput, folder));
        }
    }
}
