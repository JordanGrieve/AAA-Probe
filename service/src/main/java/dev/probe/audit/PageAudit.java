package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.browser.PageSettler;
import java.net.URI;
import org.springframework.stereotype.Component;

/**
 * Everything Probe checks on one loaded page: settles it (scrolls through it and waits for
 * animations), then runs axe-core's WCAG rules, then Probe's contrast probe.
 */
@Component
public class PageAudit {

    private final PageSettler settler;
    private final AxeAudit axe;
    private final ContrastAudit contrast;

    public PageAudit(PageSettler settler, AxeAudit axe, ContrastAudit contrast) {
        this.settler = settler;
        this.axe = axe;
        this.contrast = contrast;
    }

    public AuditReport run(Page page, URI requestedUrl) {
        // Settle first, so both checks see the page at rest, with its scroll reveals shown.
        PageSettler.Settled settled = settler.settle(page);
        // axe next, on the settled page: the contrast probe changes styles while it measures
        // (it restores them, but nothing is gained by running axe after it).
        AuditReport.Axe axeResults = axe.run(page);
        AuditReport report = contrast.run(page, requestedUrl).withAxe(axeResults).withSettled(settled);
        // "What to fix first": the contrast groups and one group per failing axe rule, ranked together.
        return report.withFixGroups(FixGroups.ranked(report.fixGroups(), FixGroups.ofAxe(axeResults.failed())));
    }
}
