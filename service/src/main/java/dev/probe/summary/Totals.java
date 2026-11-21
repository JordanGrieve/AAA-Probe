package dev.probe.summary;

import dev.probe.audit.AuditReport;
import java.util.List;

/**
 * Counts across every page of one run, contrast and axe-core together.
 *
 * @param failing failed findings that fail the job under the chosen {@link FailOn}
 */
public record Totals(int pages, int unscanned, int failed, int failing, int needsHuman, int notTested, int exempt) {

    public static Totals of(List<PageOutcome> pages, FailOn failOn) {
        int unscanned = 0;
        int failed = 0;
        int failing = 0;
        int needsHuman = 0;
        int notTested = 0;
        int exempt = 0;
        for (PageOutcome page : pages) {
            if (page.report().isEmpty()) {
                unscanned++;
                continue;
            }
            AuditReport report = page.report().get();
            failed += report.failed().size();
            failing += (int) report.failed().stream().filter(failOn::fails).count();
            needsHuman += report.needsHuman().size();
            notTested += report.notTested().size();
            exempt += report.exempt().size();
            if (report.axe() != null) {
                failed += report.axe().failed().size();
                failing += (int) report.axe().failed().stream().filter(failOn::fails).count();
                needsHuman += report.axe().needsHuman().size();
            }
        }
        return new Totals(pages.size(), unscanned, failed, failing, needsHuman, notTested, exempt);
    }
}
