package dev.probe.audit;

import com.microsoft.playwright.Page;
import dev.probe.browser.PageEvidence;
import dev.probe.browser.PageSettler;
import java.net.URI;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * Everything Probe checks on one loaded page: settles it (scrolls through it and waits for
 * animations), then runs axe-core's WCAG rules, then Probe's contrast probe, then its keyboard
 * walk and voice control checks, then, when asked, takes the evidence screenshot, and last lays
 * the page out 320 pixels wide for the reflow check, with its own screenshot.
 */
@Component
public class PageAudit {

    private final PageSettler settler;
    private final AxeAudit axe;
    private final ContrastAudit contrast;
    private final InteractionAudit interaction;
    private final PageEvidence evidence;
    private final ReflowAudit reflow;
    private final StructureAudit structure;
    private final AltAudit alt;

    public PageAudit(PageSettler settler, AxeAudit axe, ContrastAudit contrast, InteractionAudit interaction,
            PageEvidence evidence, ReflowAudit reflow, StructureAudit structure, AltAudit alt) {
        this.settler = settler;
        this.axe = axe;
        this.contrast = contrast;
        this.interaction = interaction;
        this.evidence = evidence;
        this.reflow = reflow;
        this.structure = structure;
        this.alt = alt;
    }

    /** The reflow check's screenshot, beside the main one: screenshot.jpg's is screenshot-320.jpg. */
    public static Path reflowScreenshot(Path screenshot) {
        String name = screenshot.getFileName().toString();
        int dot = name.lastIndexOf('.');
        String stem = dot > 0 ? name.substring(0, dot) : name;
        String extension = dot > 0 ? name.substring(dot) : ".jpg";
        return screenshot.resolveSibling(stem + "-320" + extension);
    }

    /** Audits the page without a screenshot: the report's evidence and boxes are null. */
    public AuditReport run(Page page, URI requestedUrl) {
        return run(page, requestedUrl, null);
    }

    /** @param screenshot where to write the evidence screenshot (JPEG), or null for none */
    public AuditReport run(Page page, URI requestedUrl, Path screenshot) {
        // Settle first, so both checks see the page at rest, with its scroll reveals shown.
        PageSettler.Settled settled = settler.settle(page);
        // axe next, on the settled page: the contrast probe changes styles while it measures
        // (it restores them, but nothing is gained by running axe after it).
        AxeAudit.Run axeRun = axe.run(page);
        AuditReport report = contrast.run(page, requestedUrl).withAxe(axeRun.axe()).withSettled(settled);
        // The keyboard walk after contrast, which leaves the page at the top with its own styles
        // back: Tab moves focus and the scroll, so it goes last but for the screenshot, and puts
        // the page back at the top with nothing focused.
        report = report.withInteraction(interaction.run(page));
        // The headings and landmarks: only read, so anywhere before the screenshot, which boxes them.
        report = report.withStructure(structure.run(page));
        report = report.withImages(alt.run(page));
        // The screenshot next: the contrast probe has shown the text again, taken its fix
        // colours off and scrolled back to the top, so the image is the page as it was measured.
        if (screenshot != null) {
            report = withEvidence(page, report, screenshot);
        }
        // Reflow last: narrowing the window lays the page out again, and its menus and sliders
        // may change as it does, so nothing else measures the page after it.
        report = report.withReflow(reflow.run(page, screenshot == null ? null : reflowScreenshot(screenshot)));
        // "What to fix first": the contrast groups and one group per failing axe, keyboard,
        // voice or reflow rule, ranked together.
        report = report.withFixGroups(FixGroups.ranked(report.fixGroups(), FixGroups.ofAxe(axeRun.axe().failed()),
                FixGroups.ofInteraction(report.interaction().failed()), FixGroups.ofReflow(report.reflow().failed())));
        // Every WCAG 2.2 criterion, with the rules that ran for it and what they found.
        return report.withCoverage(CoverageMap.of(report, axeRun.rulesRun()));
    }

    private AuditReport withEvidence(Page page, AuditReport report, Path file) {
        List<String> selectors = new ArrayList<>();
        report.failed().forEach(f -> selectors.add(f.selector()));
        report.needsHuman().forEach(h -> selectors.add(h.selector()));
        report.exempt().forEach(e -> selectors.add(e.selector()));
        if (report.axe() != null) {
            report.axe().failed().forEach(f -> selectors.add(f.selector()));
            report.axe().needsHuman().forEach(f -> selectors.add(f.selector()));
        }
        if (report.interaction() != null) {
            report.interaction().failed().forEach(f -> selectors.add(f.selector()));
            report.interaction().needsHuman().forEach(f -> selectors.add(f.selector()));
            report.interaction().keyboard().tabOrder().forEach(s -> selectors.add(s.selector()));
        }
        if (report.structure() != null) {
            report.structure().headings().forEach(h -> selectors.add(h.selector()));
            report.structure().landmarks().forEach(l -> selectors.add(l.selector()));
            report.structure().needsHuman().forEach(f -> selectors.add(f.selector()));
        }
        if (report.images() != null) {
            report.images().needsHuman().forEach(f -> selectors.add(f.selector()));
        }
        List<String> distinct = selectors.stream().distinct().toList();

        PageEvidence.Capture capture = evidence.capture(page, distinct, file);

        // HashMap, unlike Map.of, holds the nulls for elements that have no box.
        Map<String, AuditReport.Box> boxes = new HashMap<>();
        for (int i = 0; i < distinct.size(); i++) {
            PageEvidence.Box box = capture.boxes().get(i);
            boxes.put(distinct.get(i), box == null ? null : new AuditReport.Box(box.x(), box.y(), box.width(), box.height()));
        }
        PageEvidence.Screenshot shot = capture.screenshot();
        // The file name only: the report and the image travel together, so a folder would be wrong
        // as soon as they are moved (a CI artifact, a zip).
        String fileName = file.getFileName().toString();
        return report.withEvidence(new AuditReport.Evidence(fileName, shot.width(), shot.height(), shot.clipped()), boxes);
    }
}
