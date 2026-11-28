package dev.probe.summary;

import dev.probe.audit.AuditReport;
import java.util.List;
import java.util.Set;

/**
 * Counts across every page of one run, contrast and axe-core together.
 *
 * @param failed every failed finding, dismissed or not
 * @param failing failed findings that fail the job under the chosen {@link FailOn}, leaving out
 *     those dismissed by a decision in {@code probe-decisions.json}
 * @param needsHuman every needs-a-human item, decided or not
 * @param dismissed failed findings dismissed by a current decision (false-positive or
 *     not-applicable), at any level. Still counted in {@code failed} and still listed
 * @param needsHumanOpen needs-a-human items with no current decision
 */
public record Totals(int pages, int unscanned, int failed, int failing, int needsHuman, int notTested, int exempt,
        int dismissed, int needsHumanOpen) {

    public static Totals of(List<PageOutcome> pages, FailOn failOn) {
        return of(pages, failOn, List.of());
    }

    public static Totals of(List<PageOutcome> pages, FailOn failOn, List<Decision> decisions) {
        int unscanned = 0;
        int failed = 0;
        int failing = 0;
        int needsHuman = 0;
        int notTested = 0;
        int exempt = 0;
        int dismissed = 0;
        int decided = 0;
        for (PageOutcome page : pages) {
            if (page.report().isEmpty()) {
                unscanned++;
                continue;
            }
            AuditReport report = page.report().get();
            PageDecisions applied = PageDecisions.of(report, decisions);
            Set<String> dismissedKeys = applied.dismissedKeys();
            failed += report.failed().size();
            failing += (int) report.failed().stream()
                    .filter(f -> failOn.fails(f) && !dismissedKeys.contains(FindingKey.key(f)))
                    .count();
            needsHuman += report.needsHuman().size();
            notTested += report.notTested().size();
            exempt += report.exempt().size();
            if (report.axe() != null) {
                failed += report.axe().failed().size();
                failing += (int) report.axe().failed().stream()
                        .filter(f -> failOn.fails(f) && !dismissedKeys.contains(FindingKey.key(f)))
                        .count();
                needsHuman += report.axe().needsHuman().size();
            }
            if (report.interaction() != null) {
                failed += report.interaction().failed().size();
                failing += (int) report.interaction().failed().stream()
                        .filter(f -> failOn.fails(f) && !dismissedKeys.contains(FindingKey.key(f)))
                        .count();
                needsHuman += report.interaction().needsHuman().size();
            }
            if (report.reflow() != null) {
                failed += report.reflow().failed().size();
                failing += (int) report.reflow().failed().stream()
                        .filter(f -> failOn.fails(f) && !dismissedKeys.contains(FindingKey.key(f)))
                        .count();
                needsHuman += report.reflow().needsHuman().size();
            }
            if (report.structure() != null) {
                needsHuman += report.structure().needsHuman().size();
            }
            if (report.images() != null) {
                needsHuman += report.images().needsHuman().size();
            }
            dismissed += applied.dismissed().size();
            decided += applied.decided().size();
        }
        return new Totals(pages.size(), unscanned, failed, failing, needsHuman, notTested, exempt, dismissed,
                needsHuman - decided);
    }
}
