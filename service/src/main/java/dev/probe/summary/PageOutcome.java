package dev.probe.summary;

import dev.probe.audit.AuditReport;
import java.util.Optional;

/**
 * What happened when one page was scanned: its report, or why there is none.
 *
 * @param url the URL as the user gave it
 * @param exitCode the CLI's exit code for this page (0 means the report is present)
 * @param report the audit, when the scan finished
 * @param error why there is no report, from the CLI's stderr; empty when there is a report
 */
public record PageOutcome(String url, int exitCode, Optional<AuditReport> report, String error) {

    public boolean scanned() {
        return report.isPresent();
    }
}
