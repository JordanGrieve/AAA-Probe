package dev.probe.summary;

import static dev.probe.summary.Reports.ghost;
import static dev.probe.summary.Reports.grey5a;
import static dev.probe.summary.Reports.grey777;
import static dev.probe.summary.Reports.hidden;
import static dev.probe.summary.Reports.overGradient;
import static dev.probe.summary.Reports.report;
import static dev.probe.summary.Reports.scanned;
import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.AuditReport;
import dev.probe.audit.AuditReport.ContrastFinding;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.Test;

class MarkdownSummaryTest {

    private static final String PAGE = "http://localhost:8000/index.html";

    private static String render(FailOn failOn, PageOutcome... pages) {
        return MarkdownSummary.render(List.of(pages), failOn);
    }

    @Test
    void listsEachFailureWithItsVerifiedFixes() {
        String summary = render(FailOn.AAA, scanned(report(PAGE, List.of(grey777(), grey5a()), List.of(), List.of())));

        assertThat(summary)
                .contains("| Grey 777 | `main > p` | 4.47:1 | AA 4.5:1, AAA 7:1 | `color: #767676;` | `color: #595959;` |")
                .contains("| Grey 5a | `main > p.muted` | 6.89:1 | AAA 7:1 | not needed | `color: #595959;` |")
                .contains("Each fix was applied in the page and measured again before it was listed.")
                .contains("**2 failures at this level fail the job.**");
    }

    @Test
    void saysWhyNoFixIsShown() {
        String summary = render(FailOn.AAA, scanned(report(PAGE, List.of(ghost()), List.of(), List.of())));

        assertThat(summary).contains("| none: no text colour reaches it on this ground | none: no text colour reaches it on this ground |");
    }

    @Test
    void atAaOnlyAaMissesFailTheJob() {
        String summary = render(FailOn.AA, scanned(report(PAGE, List.of(grey777(), grey5a()), List.of(), List.of())));

        assertThat(summary).contains("Fails the job on: AA (WCAG 1.4.3). **1 failure at this level fails the job.**");
    }

    @Test
    void showsNeedsAHumanAndNotTestedWithReasons() {
        String summary = render(FailOn.AAA, scanned(report(PAGE, List.of(), List.of(overGradient()), List.of(hidden(), hidden()))));

        assertThat(summary)
                .contains("#### Needs a human (1)")
                .contains("| Over a gradient | `span.hero` | 1.66:1 to 21.00:1 | 4.5:1, 7:1 | non-uniform-ground |")
                .contains("#### Not tested (2)")
                .contains("- hidden: 2");
    }

    @Test
    void aPageThatWasNotScannedSaysWhy() {
        PageOutcome failed = new PageOutcome("http://localhost:9/", 1, Optional.empty(),
                "Could not load http://localhost:9/: net::ERR_CONNECTION_REFUSED");

        String summary = render(FailOn.AAA, failed);

        assertThat(summary)
                .contains("| http://localhost:9/ | Not scanned | | | |")
                .contains("**Not scanned.** Could not load http://localhost:9/: net::ERR\\_CONNECTION\\_REFUSED")
                .contains("**1 page could not be scanned.**");
    }

    /** Two pages can share their first 80 characters; the summary must still tell them apart. */
    @Test
    void pageUrlsAreNeverCut() {
        String url = "http://localhost:8000/" + "section/".repeat(20) + "page.html";

        String summary = render(FailOn.AAA, scanned(report(url, List.of(), List.of(), List.of())));

        assertThat(summary).contains("| " + url + " | 0 |").contains("### 1. " + url + "\n");
    }

    @Test
    void longListsAreCutAndPointToTheJson() {
        List<ContrastFinding> many = Collections.nCopies(MarkdownSummary.MAX_ROWS + 7, grey777());

        String summary = render(FailOn.AAA, scanned(report(PAGE, many, List.of(), List.of())));

        assertThat(summary.lines().filter(l -> l.startsWith("| Grey 777 |"))).hasSize(MarkdownSummary.MAX_ROWS);
        assertThat(summary).contains("…and 7 more in the JSON report.");
    }

    @Test
    void saysWhenTheColourSchemeDidNotTakeEffect() {
        AuditReport base = report(PAGE, List.of(), List.of(), List.of());
        AuditReport ignored = new AuditReport(base.notice(), base.tool(), base.target(),
                new AuditReport.Conditions("Chromium 140.0", 1280, 720, "light", false, "load event", 1),
                base.summary(), base.failed(), base.needsHuman(), base.exempt(), base.notTested(), base.limitations());

        assertThat(render(FailOn.AAA, scanned(ignored))).contains("light colour scheme (requested, but the page did not see it)");
    }

    /** HANDOFF §10: never "compliant" or "passes WCAG", even when nothing failed. */
    @Test
    void carriesTheNoticeAndNeverClaimsAPagePasses() {
        String summary = render(FailOn.AAA, scanned(report(PAGE, List.of(), List.of(), List.of()))).toLowerCase();

        assertThat(summary).contains(MarkdownSummary.NOTICE.toLowerCase()).contains("no measured text misses this level.");
        assertThat(Arrays.asList("compliant", "compliance", "pass", "conform", "accessible page"))
                .allSatisfy(word -> assertThat(summary).doesNotContain(word));
    }
}
