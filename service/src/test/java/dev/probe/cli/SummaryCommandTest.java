package dev.probe.cli;

import static dev.probe.summary.Reports.JSON;
import static dev.probe.summary.Reports.grey5a;
import static dev.probe.summary.Reports.grey777;
import static dev.probe.summary.Reports.report;
import static dev.probe.summary.Reports.writePage;
import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport.ContrastFinding;
import dev.probe.summary.Decision;
import dev.probe.summary.DecisionsFile;
import dev.probe.summary.FailOn;
import dev.probe.summary.ResultsFolder;
import dev.probe.summary.Totals;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import tools.jackson.databind.node.ObjectNode;

/**
 * {@code probe summary} over a results folder of scanned pages.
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

    /** The counts the summary's exit code comes from, for the folder as it stands. */
    private Totals totals(FailOn failOn, Path decisions) throws Exception {
        List<Decision> list = decisions == null ? List.of() : DecisionsFile.read(decisions, JSON).decisions();
        return Totals.of(ResultsFolder.read(folder, JSON), failOn, list);
    }

    @Test
    void failuresOnlyCountTowardsTheExitCodeAtTheFailOnLevel() throws Exception {
        writeReport(1, List.of(grey777(), grey5a()));

        assertThat(run("--fail-on", "AA", folder.toString())).isEqualTo(ProbeCli.EXIT_FINDINGS);

        assertThat(totals(FailOn.AA, null)).isEqualTo(new Totals(1, 0, 2, 1, 0, 0, 0, 0, 0));
    }

    private Path decisionsFile(String json) throws Exception {
        Path file = folder.resolveSibling(folder.getFileName() + "-decisions.json");
        Files.writeString(file, json, StandardCharsets.UTF_8);
        return file;
    }

    @Test
    void aDismissalStopsAFailureFailingTheJob() throws Exception {
        writeReport(1, List.of(grey777()));
        Path decisions = decisionsFile("""
                {"decisionsVersion": 1, "decisions": [
                  {"page": "http://localhost:8000/1", "key": "text-contrast|main > p", "fingerprint": "Grey 777|#777777|#ffffff",
                   "decision": "false-positive", "note": "On a dark photo the scan missed.", "date": "2026-11-21"}
                ]}""");

        assertThat(run("--decisions", decisions.toString(), folder.toString())).isEqualTo(ProbeCli.EXIT_OK);

        Totals totals = totals(FailOn.AAA, decisions);
        assertThat(totals.failed()).isEqualTo(1);
        assertThat(totals.failing()).isZero();
        assertThat(totals.dismissed()).isEqualTo(1);
        assertThat(totals.needsHumanOpen()).isZero();
        assertThat(stdout()).contains("##### Dismissed by your decisions (1)").contains("On a dark photo the scan missed.");
        Files.delete(decisions);
    }

    /** An invalid file is refused whole, with the problem named: a typo must not quietly change what fails. */
    @Test
    void anInvalidDecisionsFileIsAUsageError() throws Exception {
        writeReport(1, List.of(grey777()));
        Path decisions = decisionsFile("""
                {"decisionsVersion": 1, "decisions": [
                  {"page": "http://localhost:8000/1", "key": "text-contrast|main > p", "fingerprint": "Grey 777|#777777|#ffffff",
                   "decision": "false-positive", "note": "", "date": "2026-11-21"}
                ]}""");

        assertThat(run("--decisions", decisions.toString(), folder.toString())).isEqualTo(ProbeCli.EXIT_USAGE);

        assertThat(err.toString(StandardCharsets.UTF_8)).contains("decisions[0].note is empty");
        assertThat(stdout()).contains("The decisions file could not be used").contains("decisions\\[0\\].note is empty");
        Files.delete(decisions);
    }

    @Test
    void aMissingDecisionsFileIsAUsageError() throws Exception {
        writeReport(1, List.of(grey777()));

        assertThat(run("--decisions", folder.resolve("nope.json").toString(), folder.toString())).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("No decisions file at");
        assertThat(run("--decisions")).isEqualTo(ProbeCli.EXIT_USAGE);
    }

    /**
     * A decisions file covering each kind of decision (src/test/resources/decisions/), against the
     * engine's real report of audit.html: two dismissals, one stale, one no longer found, one for
     * another page.
     */
    @Test
    void eachKindOfDecisionIsAppliedToARealReport() throws Exception {
        String url = "http://127.0.0.1:8000/service/src/test/resources/pages/audit.html";
        ObjectNode report = (ObjectNode) JSON.readTree(
                Files.readString(Path.of("..", "web", "fixtures", "audit.json"), StandardCharsets.UTF_8));
        ((ObjectNode) report.get("target")).put("requestedUrl", url);
        writePage(folder, 1, url, 0, JSON.writeValueAsString(report), "");
        Path decisions = Path.of("src", "test", "resources", "decisions", "decisions.json");

        assertThat(run("--decisions", decisions.toString(), folder.toString())).isEqualTo(ProbeCli.EXIT_FINDINGS);

        Totals totals = totals(FailOn.AAA, decisions);
        assertThat(totals.failed()).isEqualTo(7);
        assertThat(totals.failing()).isEqualTo(5);
        assertThat(totals.dismissed()).isEqualTo(2);
        // Two contrast reviews, and two page structure items: audit.html has no level 1 heading and no main landmark.
        assertThat(totals.needsHuman()).isEqualTo(4);
        assertThat(totals.needsHumanOpen()).isEqualTo(3);
        assertThat(stdout())
                .contains("##### Dismissed by your decisions (2)")
                .contains("##### Decision needs a fresh look: the element changed (1)")
                .contains("##### No longer found (1)")
                .contains("1 decision is for pages this run didn't scan");
    }

    @Test
    void pagesAreSummarisedInScanOrder() throws Exception {
        writeReport(2, List.of());
        writeReport(10, List.of());
        writeReport(1, List.of());

        run(folder.toString());

        assertThat(stdout()).containsSubsequence("### 1. " + PAGE + "1", "### 2. " + PAGE + "2", "### 3. " + PAGE + "10");
    }

    /** Each page's screenshot sits next to its report; the summary reads past it. */
    @Test
    void screenshotsInTheFolderAreNotPages() throws Exception {
        writeReport(1, List.of(grey777()));
        Files.write(folder.resolve("page-001.jpg"), new byte[] {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, 0x00});

        assertThat(run(folder.toString())).isEqualTo(ProbeCli.EXIT_FINDINGS);

        Totals totals = totals(FailOn.AAA, null);
        assertThat(totals.pages()).isEqualTo(1);
        assertThat(totals.unscanned()).isZero();
        assertThat(totals.failed()).isEqualTo(1);
    }

    @Test
    void anOptionItDoesNotKnowIsRefused() throws Exception {
        writeReport(1, List.of());

        assertThat(run("--outputs", folder.resolve("out.txt").toString(), folder.toString())).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("Unexpected argument: --outputs");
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
