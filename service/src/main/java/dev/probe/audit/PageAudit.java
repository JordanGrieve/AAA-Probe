package dev.probe.audit;

import com.microsoft.playwright.Page;
import java.net.URI;
import org.springframework.stereotype.Component;

/** Everything Probe checks on one loaded page: axe-core's WCAG rules, then Probe's contrast probe. */
@Component
public class PageAudit {

    private final AxeAudit axe;
    private final ContrastAudit contrast;

    public PageAudit(AxeAudit axe, ContrastAudit contrast) {
        this.axe = axe;
        this.contrast = contrast;
    }

    public AuditReport run(Page page, URI requestedUrl) {
        // axe first, on the page exactly as it loaded: the contrast probe changes styles while
        // it measures (it restores them, but nothing is gained by running axe after it).
        AuditReport.Axe axeResults = axe.run(page);
        return contrast.run(page, requestedUrl).withAxe(axeResults);
    }
}
