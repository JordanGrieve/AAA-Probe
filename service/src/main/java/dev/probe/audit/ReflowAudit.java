package dev.probe.audit;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.ViewportSize;
import dev.probe.audit.AuditReport.Box;
import dev.probe.audit.AuditReport.Evidence;
import dev.probe.audit.AuditReport.Reflow;
import dev.probe.audit.AuditReport.RuleFinding;
import dev.probe.audit.InteractionAudit.Rule;
import dev.probe.browser.PageEvidence;
import dev.probe.probes.reflow.ReflowProbe;
import dev.probe.probes.reflow.ReflowProbe.Element;
import dev.probe.probes.reflow.ReflowProbe.Measured;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.springframework.stereotype.Component;

/**
 * The reflow check (WCAG 1.4.10): lays the page out {@link ReflowProbe#WIDTH} CSS pixels wide,
 * as a 1280 pixel window zoomed to 400% would, and reports what passes the window's right edge.
 *
 * <p>Failed when ordinary content (text, a picture, a box) makes the page scroll sideways, or is
 * cut off at the edge. A person must judge content WCAG allows to need two dimensions (a data
 * table, code, a map, a video, a drawing), and a page that scrolls sideways for no element the
 * check could find. Content that scrolls inside its own box, such as a carousel, is not counted.
 * What the check can't see, such as a menu that only opens at wider widths, is left to a person.
 */
@Component
public class ReflowAudit {

    static final String PROBE = "reflow";
    static final Rule REFLOW = new Rule("reflow", PROBE, "Content runs past the right edge at 320px wide",
            "https://www.w3.org/WAI/WCAG22/Understanding/reflow.html");

    /** What each kind of two-dimensional content is called in a message, by its tag. */
    private static final Map<String, String> TWO_DIMENSIONAL = Map.of(
            "table", "a table",
            "pre", "a code block",
            "canvas", "a drawing (canvas)",
            "video", "a video",
            "iframe", "an embedded frame, such as a map",
            "svg", "a graphic (SVG)",
            "math", "a formula");

    private final ReflowProbe probe;
    private final PageEvidence evidence;

    public ReflowAudit(ReflowProbe probe, PageEvidence evidence) {
        this.probe = probe;
        this.evidence = evidence;
    }

    /**
     * Measures the page at {@link ReflowProbe#WIDTH} pixels, photographs it there when asked,
     * then puts the window back as it was.
     *
     * @param screenshot where to write the screenshot at that width (JPEG), or null for none
     */
    public Reflow run(Page page, Path screenshot) {
        ViewportSize before = page.viewportSize();
        Measured measured = probe.measure(page);
        List<RuleFinding> failed = new ArrayList<>();
        List<RuleFinding> needsHuman = new ArrayList<>();
        for (Element element : measured.elements()) {
            String edge = String.format(Locale.UK, "reaches %,dpx past the right edge", element.right() - measured.width());
            String where = measured.cutOff()
                    ? edge + ", where the page cuts it off, so that part can't be seen."
                    : edge + ", so the page scrolls sideways.";
            String first = element.kind().equals("text")
                    ? String.format(Locale.UK, "At %dpx wide its text %s", measured.width(), where.replace("reaches", "runs"))
                    : String.format(Locale.UK, "At %dpx wide it is %,dpx wide and %s", measured.width(), element.width(), where);
            if (element.twoDimensional() != null) {
                needsHuman.add(InteractionAudit.finding(REFLOW, element.selector(), element.html(), List.of(first,
                        "It is or holds " + TWO_DIMENSIONAL.getOrDefault(element.twoDimensional(), "a grid")
                                + ", which WCAG allows to need two dimensions to be understood. Check whether it does,"
                                + " or whether it could fit, wrap or scroll inside its own box.")));
            } else if (element.kind().equals("text")) {
                failed.add(InteractionAudit.finding(REFLOW, element.selector(), element.html(), List.of(first,
                        "A long word, address or number that can't wrap onto a new line does this.")));
            } else {
                failed.add(InteractionAudit.finding(REFLOW, element.selector(), element.html(), List.of(first)));
            }
        }
        if (measured.elements().isEmpty() && measured.pageWidth() > measured.width() && !measured.cutOff()) {
            needsHuman.add(InteractionAudit.finding(REFLOW, "html", "<html>", List.of(String.format(Locale.UK,
                    "At %dpx wide the page is %,dpx wide, so it scrolls sideways, but WCAG Checker couldn't find"
                            + " the element that pushes it. Scroll it sideways at that width to see what is there.",
                    measured.width(), measured.pageWidth()))));
        }

        Evidence shot = null;
        if (screenshot != null) {
            List<String> selectors = new ArrayList<>();
            failed.forEach(f -> selectors.add(f.selector()));
            needsHuman.forEach(f -> selectors.add(f.selector()));
            PageEvidence.Capture capture = evidence.capture(page, selectors, screenshot);
            List<Box> boxes = capture.boxes().stream()
                    .map(b -> b == null ? null : new Box(b.x(), b.y(), b.width(), b.height())).toList();
            failed.replaceAll(f -> f.withBox(boxes.get(selectors.indexOf(f.selector()))));
            needsHuman.replaceAll(f -> f.withBox(boxes.get(selectors.indexOf(f.selector()))));
            PageEvidence.Screenshot image = capture.screenshot();
            shot = new Evidence(screenshot.getFileName().toString(), image.width(), image.height(), image.clipped());
        }
        if (before != null) {
            probe.restore(page, before);
        }
        return new Reflow(List.of(REFLOW.id()), measured.width(), measured.pageWidth(), measured.cutOff(),
                measured.limited(), List.copyOf(failed), List.copyOf(needsHuman), shot);
    }
}
