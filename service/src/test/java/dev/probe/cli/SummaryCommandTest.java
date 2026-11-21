package dev.probe.cli;

import static dev.probe.summary.Reports.JSON;
import static dev.probe.summary.Reports.grey5a;
import static dev.probe.summary.Reports.grey777;
import static dev.probe.summary.Reports.report;
import static dev.probe.summary.Reports.writePage;
import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.ContrastFinding;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * {@code probe summary} over a results folder, as the GitHub Action calls it.
 *
 * <p>{@code @TempDir} gives each test a fresh empty folder and deletes it afterwards.
 */
class SummaryCommandTest {

    private static final String PAGE = "http://localhost:8000/";

    @TempDir
    Path folder;

    private final ByteArrayOutputStream out = new ByteArrayOutputStream();
    private final ByteArrayOutputStream err = new ByteArrayOutputStream();

    private int run(String... args) {
        return new SummaryCommand(JSON).execute(List.of(args), new PrintStream(out, true, StandardCharsets.UTF_8),
                new PrintStream(err, true, StandardCharsets.UTF_8));
    }

    private void writeReport(int number, List<ContrastFinding> failed) throws Exception {
        writePage(folder, number, PAGE + number, 0, JSON.writeValueAsString(report(PAGE + number, failed, List.of(), List.of())), "");
    }

    private String stdout() {
        return out.toString(StandardCharsets.UTF_8);
    }

    @Test
    void failuresAtTheLevelGiveExitFour() throws Exception {
        writeReport(1, List.of(grey777()));

        assertThat(run(folder.toString())).isEqualTo(ProbeCli.EXIT_FINDINGS);
        assertThat(stdout()).contains("## Probe").contains("`color: #767676;`");
    }

    @Test
    void aaaOnlyMissesDoNotFailAnAaRun() throws Exception {
        writeReport(1, List.of(grey5a()));

        assertThat(run("--fail-on", "AA", folder.toString())).isEqualTo(ProbeCli.EXIT_OK);
        assertThat(stdout()).contains("| Grey 5a |");
    }

    @Test
    void neverOnlyReports() throws Exception {
        writeReport(1, List.of(grey777()));

        assertThat(run("--fail-on", "never", folder.toString())).isEqualTo(ProbeCli.EXIT_OK);
    }

    @Test
    void nothingFailedGivesExitZero() throws Exception {
        writeReport(1, List.of());

        assertThat(run(folder.toString())).isEqualTo(ProbeCli.EXIT_OK);
    }

    /** A scan that did not happen must not look like one that found nothing, whatever --fail-on says. */
    @Test
    void aPageThatCouldNotBeScannedFailsEvenWhenReportingOnly() throws Exception {
        writeReport(1, List.of());
        writePage(folder, 2, "http://localhost:9/", ProbeCli.EXIT_LOAD_FAILED, "",
                "Could not load http://localhost:9/: net::ERR_CONNECTION_REFUSED\n");

        assertThat(run("--fail-on", "never", folder.toString())).isEqualTo(ProbeCli.EXIT_LOAD_FAILED);
        assertThat(stdout()).contains("net::ERR\\_CONNECTION\\_REFUSED");
    }

    @Test
    void aTimedOutPageIsNotScanned() throws Exception {
        writePage(folder, 1, PAGE, ProbeCli.EXIT_TIMEOUT, "", "Audit stopped after 120s (probe.timeout).\n");

        assertThat(run(folder.toString())).isEqualTo(ProbeCli.EXIT_LOAD_FAILED);
        assertThat(stdout()).contains("**Not scanned.** Audit stopped after 120s \\(probe.timeout\\).");
    }

    @Test
    void aPageWithNoExitCodeDidNotFinish() throws Exception {
        writePage(folder, 1, PAGE, 0, "", "");
        Files.delete(folder.resolve("page-001.exit"));

        assertThat(run(folder.toString())).isEqualTo(ProbeCli.EXIT_LOAD_FAILED);
        assertThat(stdout()).contains("The scan did not finish");
    }

    @Test
    void aReportThatIsNotJsonIsNotScanned() throws Exception {
        writePage(folder, 1, PAGE, 0, "{ not json", "");

        assertThat(run(folder.toString())).isEqualTo(ProbeCli.EXIT_LOAD_FAILED);
        assertThat(stdout()).contains("The report could not be read");
    }

    @Test
    void writesCountsForGithubOutputs() throws Exception {
        writeReport(1, List.of(grey777(), grey5a()));
        Path outputs = folder.resolveSibling(folder.getFileName() + "-outputs.txt");
        Files.writeString(outputs, "earlier=kept\n");

        run("--fail-on", "AA", "--github-output", outputs.toString(), folder.toString());

        assertThat(Files.readAllLines(outputs)).containsExactly(
                "earlier=kept", "pages=1", "unscanned=0", "failed=2", "failing=1", "needs-human=0", "not-tested=0", "exempt=0");
        Files.delete(outputs);
    }

    @Test
    void pagesAreSummarisedInScanOrder() throws Exception {
        writeReport(2, List.of());
        writeReport(10, List.of());
        writeReport(1, List.of());

        run(folder.toString());

        assertThat(stdout()).containsSubsequence("### 1. " + PAGE + "1", "### 2. " + PAGE + "2", "### 3. " + PAGE + "10");
    }

    /** The Action writes each page's screenshot next to its report; the summary reads past it. */
    @Test
    void screenshotsInTheFolderAreNotPages() throws Exception {
        writeReport(1, List.of(grey777()));
        Files.write(folder.resolve("page-001.jpg"), new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00});
        Path outputs = folder.resolveSibling(folder.getFileName() + "-outputs.txt");

        assertThat(run("--github-output", outputs.toString(), folder.toString())).isEqualTo(ProbeCli.EXIT_FINDINGS);

        assertThat(Files.readAllLines(outputs)).contains("pages=1", "unscanned=0", "failed=1");
        Files.delete(outputs);
    }

    @Test
    void rejectsBadArguments() throws Exception {
        assertThat(run()).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(run("--fail-on", "A", folder.toString())).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(run("--fail-on")).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(run(folder.toString(), "extra")).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(run(folder.resolve("missing").toString())).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(run(folder.toString())).as("an empty folder").isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("--fail-on must be AAA, AA or never, not: A");
    }
}
