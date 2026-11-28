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

    /** The reflow check's findings get their own lists, and count towards failing the job. */
    @Test
    void listsWhatPassesTheEdgeAt320PixelsWide() {
        AuditReport.RuleFinding wide = new AuditReport.RuleFinding("reflow", "reflow", List.of("1.4.10"), "AA", null,
                "Content runs past the right edge at 320px wide", "https://www.w3.org/WAI/WCAG22/Understanding/reflow.html",
                "main > div.wide", "<div class=\"wide\">", List.of("At 320px wide it is 600px wide and reaches 296px past"
                        + " the right edge, so the page scrolls sideways."), null, dev.probe.audit.RuleContent.about("reflow"));
        AuditReport base = report(PAGE, List.of(), List.of(), List.of());
        AuditReport withReflow = base.withReflow(new AuditReport.Reflow(List.of("reflow"), 320, 616, false, false,
                List.of(wide), List.of(), null));

        String summary = render(FailOn.AA, scanned(withReflow));

        assertThat(summary)
                .contains("#### Reflow at 320px wide: failed (1)\n\nAt 320px wide the page was 616px wide, so it scrolls sideways.")
                .contains("| `main > div.wide` | At 320px wide it is 600px wide and reaches 296px past the right edge,")
                .contains("**1 failure at this level fails the job.**");
    }

    /** The page structure check's findings get their own list, for a person; they never fail the job. */
    @Test
    void listsWhatAPersonShouldCheckInThePagesStructure() {
        AuditReport.RuleFinding skip = new AuditReport.RuleFinding("structure", "heading-level-skip", List.of("1.3.1"), "A",
                null, "A heading level is skipped", "https://www.w3.org/WAI/WCAG22/Understanding/info-and-relationships.html",
                "main > h4", "<h4>Too deep</h4>", List.of("It is a level 4 heading straight after a level 2 heading, so level 3"
                        + " is skipped."), null, dev.probe.audit.RuleContent.about("heading-level-skip"));
        AuditReport withStructure = report(PAGE, List.of(), List.of(), List.of()).withStructure(new AuditReport.Structure(
                List.of("heading-level-skip"), List.of(new AuditReport.Heading(2, "Section", "main > h2", "<h2>", null),
                        new AuditReport.Heading(4, "Too deep", "main > h4", "<h4>", null)),
                List.of(new AuditReport.Landmark("main", "", "main", "<main>", null)), false, List.of(skip)));

        String summary = render(FailOn.AAA, scanned(withStructure));

        assertThat(summary)
                .contains("#### Page structure: needs a human (1)\n\nThe page has 2 headings and 1 landmark.")
                .contains("| `main > h4` | It is a level 4 heading straight after a level 2 heading")
                .doesNotContain("fails the job");
    }

    /** The alt text alerts get their own list, for a person; they never fail the job. */
    @Test
    void listsTheAltTextAPersonShouldLookAt() {
        AuditReport.RuleFinding photo = new AuditReport.RuleFinding("alt", "alt-suspicious", List.of("1.1.1"), "A", null,
                "Alt text may not say what the picture shows", "https://www.w3.org/WAI/WCAG22/Understanding/non-text-content.html",
                "main > img", "<img alt=\"photo\">", List.of("Its alt text is “photo”, which says there is a picture but not what"
                        + " it shows."), null, dev.probe.audit.RuleContent.about("alt-suspicious"));
        AuditReport withImages = report(PAGE, List.of(), List.of(), List.of())
                .withImages(new AuditReport.Images(List.of("alt-suspicious"), 9, List.of(photo)));

        String summary = render(FailOn.AAA, scanned(withImages));

        assertThat(summary)
                .contains("#### Alt text: needs a human (1)\n\nProbe read the alt text of 9 pictures shown on the page.")
                .contains("| `main > img` | Its alt text is “photo”")
                .doesNotContain("fails the job");
    }

    /** One line per group, in the report's order, above the full lists. */
    @Test
    void showsWhatToFixFirstAboveTheFindings() {
        AuditReport report = report(PAGE, List.of(grey777()), List.of(), List.of()).withFixGroups(List.of(
                Reports.axeGroup("image-alt", "1.1.1", "A", 3),
                Reports.grey777Group(),
                Reports.bothSidesGroup(),
                Reports.greyGroup(),
                Reports.axeGroup("button-name", "4.1.2", "A", 1)));

        String summary = render(FailOn.AAA, scanned(report));

        assertThat(summary).contains(String.join("\n",
                "#### What to fix first (5)",
                "",
                "1. Fix `image-alt` (1.1.1, A): 3 elements. Some images have no text alternative, so what they show or"
                        + " do is lost to anyone who cannot see them.",
                "2. Change `#777777` to `#767676` (verified, AA) or `#595959` (verified, AAA): clears 2 failures",
                "3. `#888888` (AA): no single colour clears all 2 failures; no shared AA colour: no one colour meets it on"
                        + " every ground; no shared AAA colour: no one colour meets it on every ground. Each element's own"
                        + " fix is listed below.",
                "4. Change `#9397ab` to `#abb0c4` (verified, AAA): clears 15 failures",
                "5. Fix `button-name` (4.1.2, A): 1 element. Some buttons have no name, so assistive technology cannot"
                        + " say what they do.",
                "",
                "Ranked by WCAG level, then by how many failures one change clears. Each shared colour was applied to"
                        + " every element in its group at once and measured again before it was listed."));
        assertThat(summary.indexOf("#### What to fix first")).as("near the top of the page section")
                .isLessThan(summary.indexOf("#### Contrast: failed"));
    }

    /** Ink and rule names come from the scanned page or axe; they go through the Markdown helpers. */
    @Test
    void fixGroupNamesAreEscaped() {
        AuditReport report = report(PAGE, List.of(), List.of(), List.of())
                .withFixGroups(List.of(Reports.axeGroup("odd|rule", "1.1.1", "A", 2)));

        assertThat(render(FailOn.AAA, scanned(report))).contains("1. Fix `odd\\|rule` (1.1.1, A): 2 elements");
    }

    /**
     * One line per page on how much of WCAG 2.2 automation reached: counts only, 4.1.1 (obsolete)
     * left out. With axe's image-alt and identical-links-same-purpose added to contrast's two
     * criteria, four are reached.
     */
    @Test
    void saysHowManyCriteriaNeedAPerson() {
        AuditReport contrastOnly = report(PAGE, List.of(grey777()), List.of(), List.of());
        AuditReport withAxe = Reports.withAxe(contrastOnly,
                List.of(Reports.rule("image-alt", "1.1.1", "A", "img", IMAGE_ALT_URL, List.of("m"))),
                List.of(Reports.rule("identical-links-same-purpose", "2.4.9", "AAA", "a", IMAGE_ALT_URL, List.of())));

        assertThat(render(FailOn.AAA, scanned(contrastOnly))).contains("\n\nAutomated checks cover 2 of 86 WCAG 2.2"
                + " criteria at least in part; the other 84 need a person (see the report's coverage).\n");
        assertThat(render(FailOn.AAA, scanned(withAxe))).contains("Automated checks cover 4 of 86 WCAG 2.2"
                + " criteria at least in part; the other 82 need a person (see the report's coverage).");
    }

    /** A report from before coverage existed has none; the page still renders, without the line. */
    @Test
    void aReportWithoutCoverageSkipsTheLine() {
        AuditReport report = report(PAGE, List.of(grey777()), List.of(), List.of()).withCoverage(null);

        assertThat(render(FailOn.AAA, scanned(report))).doesNotContain("Automated checks cover").contains("Grey 777");
    }

    /** A report from before fix groups existed has none; the page still renders. */
    @Test
    void aReportWithoutFixGroupsSkipsTheSection() {
        AuditReport report = report(PAGE, List.of(grey777()), List.of(), List.of()).withFixGroups(null);

        assertThat(render(FailOn.AAA, scanned(report))).doesNotContain("What to fix first").contains("| Grey 777 |");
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
                .contains("#### Contrast: needs a human (1)")
                .contains("| Over a gradient | `span.hero` | 1.66:1 to 21.00:1 | 4.5:1, 7:1 | non-uniform-ground |")
                .contains("#### Contrast: not tested (2)")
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
        AuditReport ignored = new AuditReport(base.schemaVersion(), base.notice(), base.tool(), base.target(),
                new AuditReport.Conditions("Chromium 140.0", 1280, 720, "light", false, "load event", 1, null),
                base.summary(), base.failed(), base.needsHuman(), base.exempt(), base.notTested(), base.limitations(), base.axe(), base.interaction(), base.reflow(), base.structure(), base.images(), base.fixGroups(), base.evidence(), base.coverage());

        assertThat(render(FailOn.AAA, scanned(ignored))).contains("light colour scheme (requested, but the page did not see it)");
    }

    private static AuditReport settled(AuditReport.Settled settled) {
        AuditReport base = report(PAGE, List.of(), List.of(), List.of());
        return new AuditReport(base.schemaVersion(), base.notice(), base.tool(), base.target(),
                new AuditReport.Conditions("Chromium 140.0", 1280, 720, "light", true, "load event, a scroll", 1, settled),
                base.summary(), base.failed(), base.needsHuman(), base.exempt(), base.notTested(), base.limitations(), base.axe(), base.interaction(), base.reflow(), base.structure(), base.images(), base.fixGroups(), base.evidence(), base.coverage());
    }

    @Test
    void saysWhereSettlingThePageFellShort() {
        String summary = render(FailOn.AAA, scanned(settled(new AuditReport.Settled(30, false, 2, 0))));

        assertThat(summary)
                .contains("after the load event, a scroll, from 1 screenshot.")
                .contains("The page kept growing, so Probe stopped scrolling after 30 screens.")
                .contains("2 animations had not finished when Probe measured.");
    }

    @Test
    void saysNothingMoreWhenThePageSettled() {
        String summary = render(FailOn.AAA, scanned(settled(new AuditReport.Settled(3, true, 0, 1))));

        assertThat(summary).doesNotContain("kept growing").doesNotContain("had not finished");
    }

    private static final String IMAGE_ALT_URL = "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI";

    @Test
    void listsAxeFindingsWithTheirRuleAndCriterion() {
        AuditReport report = Reports.withAxe(report(PAGE, List.of(), List.of(), List.of()),
                List.of(Reports.rule("image-alt", "1.1.1", "A", "main > img", IMAGE_ALT_URL,
                        List.of("Element does not have an alt attribute", "aria-label attribute does not exist or is empty"))),
                List.of(Reports.rule("identical-links-same-purpose", "2.4.9", "AAA", "a.more", IMAGE_ALT_URL, List.of())));

        String summary = render(FailOn.AAA, scanned(report));

        assertThat(summary)
                .contains("| " + PAGE + " | 1 | 1 | 0 | 0 |")
                .contains("#### Other WCAG rules: failed (1)")
                .contains("Checked by axe-core 4.14.1 (57 rules run). axe describes each problem; Probe does not compute fixes for these rules yet.")
                .contains("| [image-alt](" + IMAGE_ALT_URL + ") | 1.1.1 \\(A\\) | `main > img` | Element does not have an alt attribute (1 more check in the JSON) |")
                .contains("#### Other WCAG rules: needs a human (1)")
                .contains("| [identical-links-same-purpose](" + IMAGE_ALT_URL + ") | 2.4.9 \\(AAA\\) | `a.more` | Rule identical-links-same-purpose |");
    }

    /** Only Deque's own rule pages are linked; anything else is shown as plain text. */
    @Test
    void linksOnlyToDequesRulePages() {
        AuditReport report = Reports.withAxe(report(PAGE, List.of(), List.of(), List.of()),
                List.of(Reports.rule("odd", "1.1.1", "A", "img", "https://evil.example/x", List.of("m"))), List.of());

        assertThat(render(FailOn.AAA, scanned(report))).contains("| odd | 1.1.1 \\(A\\) |").doesNotContain("evil.example");
    }

    @Test
    void axeFindingsFailTheJobByTheirLevel() {
        AuditReport report = Reports.withAxe(report(PAGE, List.of(), List.of(), List.of()),
                List.of(Reports.rule("button-name", "4.1.2", "A", "button", IMAGE_ALT_URL, List.of("m")),
                        Reports.rule("link-in-text-block", "1.4.1", "A", "a", IMAGE_ALT_URL, List.of("m")),
                        Reports.rule("target-size-enhanced", "2.5.5", "AAA", "a", IMAGE_ALT_URL, List.of("m"))),
                List.of());

        assertThat(Totals.of(List.of(scanned(report)), FailOn.AAA).failing()).isEqualTo(3);
        assertThat(Totals.of(List.of(scanned(report)), FailOn.AA).failing()).isEqualTo(2);
        assertThat(Totals.of(List.of(scanned(report)), FailOn.NEVER).failing()).isZero();
    }

    /** HANDOFF §10: never "compliant" or "passes WCAG", even when nothing failed. */
    @Test
    void carriesTheNoticeAndNeverClaimsAPagePasses() {
        String summary = render(FailOn.AAA, scanned(report(PAGE, List.of(), List.of(), List.of()))).toLowerCase();

        assertThat(summary).contains(MarkdownSummary.NOTICE.toLowerCase()).contains("no measured text misses this level.");
        assertThat(Arrays.asList("compliant", "compliance", "pass", "conform", "accessible page"))
                .allSatisfy(word -> assertThat(summary).doesNotContain(word));
    }

    private static String renderWith(FailOn failOn, List<Decision> decisions, PageOutcome... pages) {
        return MarkdownSummary.render(List.of(pages), failOn, new DecisionsFile("probe-decisions.json", decisions));
    }

    /** A dismissed failure is never hidden: it stays in the failed table and is listed again with its note. */
    @Test
    void aDismissedFailureStaysListedWithItsNote() {
        Decision dismissal = new Decision(PAGE, "text-contrast|main > p", "Grey 777|#777777|#ffffff",
                Decision.Kind.FALSE_POSITIVE, "Sits on a dark photo | not white", "Sam", "2026-11-21");

        String summary = renderWith(FailOn.AAA, List.of(dismissal),
                scanned(report(PAGE, List.of(grey777(), grey5a()), List.of(), List.of())));

        assertThat(summary)
                .contains("| Grey 777 | `main > p` | 4.47:1 |")
                .contains("**1 failure at this level fails the job.** 1 failure was dismissed by your decisions")
                .contains("##### Dismissed by your decisions (1)")
                .contains("| Grey 777 | `main > p` | false positive | Sits on a dark photo \\| not white | Sam | 2026-11-21 |")
                .contains("| " + PAGE + " | 2 | 1 | 0 | 0 | 0 | 0 |")
                .contains("1 decision read from `probe-decisions.json`");
    }

    /** With everything at the level dismissed, the summary must not say nothing misses the level. */
    @Test
    void neverSaysNothingMissesTheLevelWhenFailuresWereDismissed() {
        Decision dismissal = new Decision(PAGE, "text-contrast|main > p", "Grey 777|#777777|#ffffff",
                Decision.Kind.NOT_APPLICABLE, "Part of the logo.", null, "2026-11-21");

        String summary = renderWith(FailOn.AAA, List.of(dismissal), scanned(report(PAGE, List.of(grey777()), List.of(), List.of())));

        assertThat(summary)
                .doesNotContain("No measured text misses this level.")
                .contains("Once your decisions are applied, no failure at this level is left to fail the job.")
                .contains("| Grey 777 | `main > p` | not applicable | Part of the logo. | not given | 2026-11-21 |");
    }

    @Test
    void listsStaleDecisionsWithThenAndNow() {
        Decision stale = new Decision(PAGE, "text-contrast|main > p", "Grey 777|#888888|#ffffff",
                Decision.Kind.FALSE_POSITIVE, "Checked.", null, "2026-11-21");

        String summary = renderWith(FailOn.AAA, List.of(stale), scanned(report(PAGE, List.of(grey777()), List.of(), List.of())));

        assertThat(summary)
                .contains("**1 failure at this level fails the job.**")
                .doesNotContain("##### Dismissed by your decisions")
                .contains("| " + PAGE + " | 1 | 0 | 0 | 0 | 0 | 0 |")
                .contains("##### Decision needs a fresh look: the element changed (1)")
                .contains("| Grey 777 | `main > p` | false positive | Checked. | `Grey 777\\|#888888\\|#ffffff` | `Grey 777\\|#777777\\|#ffffff` |");
    }

    @Test
    void listsDecidedNotUsedAndNoLongerFound() {
        List<Decision> decisions = List.of(
                new Decision(PAGE, "text-contrast|span.hero", "Over a gradient|#000000|#333333", Decision.Kind.MEETS,
                        "Read it on the real photo.", "Sam", "2026-11-21"),
                new Decision(PAGE, "text-contrast|main > p", "Grey 777|#777777|#ffffff", Decision.Kind.MEETS,
                        "Looks fine to me.", null, "2026-11-21"),
                new Decision(PAGE, "text-contrast|p.gone", "Gone|#777777|#ffffff", Decision.Kind.FALSE_POSITIVE,
                        "Old.", null, "2026-11-20"),
                new Decision("http://localhost:8000/elsewhere", "text-contrast|p", "x", Decision.Kind.FALSE_POSITIVE,
                        "Other page.", null, "2026-11-20"));

        String summary = renderWith(FailOn.AAA, decisions,
                scanned(report(PAGE, List.of(grey777()), List.of(overGradient()), List.of())));

        assertThat(summary)
                .contains("##### Needs a human: decided (1)")
                .contains("| Over a gradient | `span.hero` | meets | Read it on the real photo. | Sam | 2026-11-21 |")
                .contains("##### Decisions not used (1)")
                .contains("##### No longer found (1)")
                .contains("| `text-contrast\\|p.gone` | false positive | Old. | not given | 2026-11-20 |")
                .contains("1 decision is for pages this run didn't scan, so it was not used.")
                .contains("| " + PAGE + " | 1 | 0 | 1 | 0 | 0 | 0 |");
    }

    /** Without a decisions file the summary is exactly as it was. */
    @Test
    void withoutADecisionsFileNothingChanges() {
        PageOutcome page = scanned(report(PAGE, List.of(grey777()), List.of(overGradient()), List.of()));

        assertThat(MarkdownSummary.render(List.of(page), FailOn.AAA, DecisionsFile.NONE))
                .isEqualTo(render(FailOn.AAA, page))
                .doesNotContain("decision")
                .contains("| Page | Failed | Needs a human | Not tested | Exempt |");
    }
}
