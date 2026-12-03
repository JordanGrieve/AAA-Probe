package dev.probe.probes.reflow;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.ViewportSize;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import java.time.Duration;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Narrows the window to {@link #WIDTH} CSS pixels and measures what passes its right edge
 * (WCAG 1.4.10, Reflow). The window is left narrow, so the caller can photograph the page as it
 * was measured; {@link #restore(Page, ViewportSize)} puts it back.
 */
@Component
public class ReflowProbe {

    /** WCAG 1.4.10's width: a 1280 pixel window zoomed to 400%. */
    public static final int WIDTH = 320;
    /** A 720 pixel window at 400%, so the page sees the window a zoomed-in person would. */
    public static final int HEIGHT = 180;
    /** Time for the page's resize handlers and media queries to lay it out again. */
    static final Duration LAYOUT = Duration.ofMillis(500);

    private static final String KEY = "probe.reflow";
    private static final String INSTALL = ProbeScripts.installer("reflow.js", KEY);
    private static final String MEASURE = ProbeScripts.method(KEY, "measure");

    private final JsonMapper json;

    public ReflowProbe(JsonMapper json) {
        this.json = json;
    }

    /**
     * What passes the edge at {@link #WIDTH} pixels.
     *
     * @param width the window's width inside, after scroll bars
     * @param pageWidth how wide the page is at that width; wider than {@code width} when it
     *     scrolls or cuts something off
     * @param cutOff the page hides what passes the edge instead of scrolling to it
     * @param limited the list stopped at its limit, so there may be more
     */
    public record Measured(int width, int pageWidth, boolean cutOff, boolean limited, List<Element> elements) {}

    /**
     * One element that reaches past the edge: the outermost one on its branch.
     *
     * @param kind "box" when its own box passes the edge, "text" when its box fits and its text
     *     runs out of it
     * @param right how far from the page's left edge it reaches, in CSS pixels
     * @param twoDimensional the tag of the two-dimensional content it is or holds (table, pre,
     *     canvas, video, iframe, svg, math, or a grid's role's element), or null
     */
    public record Element(String selector, String html, String kind, int width, int right, String twoDimensional) {}

    /** Narrows the window, waits for the page to lay itself out again, and measures it. */
    public Measured measure(Page page) {
        page.setViewportSize(WIDTH, HEIGHT);
        page.waitForTimeout(LAYOUT.toMillis());
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate(INSTALL);
            return json.convertValue(world.evaluate(MEASURE), Measured.class);
        }
    }

    /** Puts the window back to its size before {@link #measure(Page)}, and the page at the top. */
    public void restore(Page page, ViewportSize size) {
        page.setViewportSize(size.width, size.height);
        page.waitForTimeout(LAYOUT.toMillis());
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate("() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' })");
        }
    }
}
