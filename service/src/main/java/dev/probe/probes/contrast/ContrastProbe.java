package dev.probe.probes.contrast;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.options.ScreenshotAnimations;
import com.microsoft.playwright.options.ScreenshotCaret;
import com.microsoft.playwright.options.ViewportSize;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import dev.probe.probes.contrast.ContrastReport.Conditions;
import dev.probe.probes.contrast.ContrastReport.Requirement;
import dev.probe.probes.contrast.ContrastReport.TextContrast;
import dev.probe.probes.contrast.GroundSampler.GroundSample;
import dev.probe.probes.contrast.InkReport.InkOverride;
import dev.probe.probes.contrast.InkReport.SkippedText;
import dev.probe.probes.contrast.InkReport.TextInk;
import java.awt.image.BufferedImage;
import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeMap;
import javax.imageio.ImageIO;
import org.springframework.stereotype.Component;
import tools.jackson.core.type.TypeReference;
import tools.jackson.databind.json.JsonMapper;

/**
 * Measures text contrast on a loaded page: ink from computed style (probes/contrast.js),
 * ground from the pixels behind each glyph box in a screenshot taken with the ink hidden.
 */
@Component
public class ContrastProbe {

    private static final String KEY = "probe.contrast";

    /** Upper bound on viewport screenshots per page, which bounds scan time on long pages. */
    static final int MAX_SCREENSHOTS = 40;

    /** Best ratio more than 5% above the worst marks the ground as non-uniform. */
    static final double NON_UNIFORM_SPREAD = 1.05;

    private static final String INSTALL = ProbeScripts.installer("contrast.js", KEY);
    private static final String MEASURE_INK = ProbeScripts.method(KEY, "measureInk");
    private static final String GLYPH_BOXES = ProbeScripts.method(KEY, "glyphBoxes");
    private static final String SCROLL_TO_TEXT = ProbeScripts.method(KEY, "scrollToText");
    private static final String HIDE_INK = ProbeScripts.method(KEY, "hideInk");
    private static final String SHOW_INK = ProbeScripts.method(KEY, "showInk");
    private static final String OVERRIDE_INK = ProbeScripts.method(KEY, "overrideInk");
    private static final String RESTORE_INK = ProbeScripts.method(KEY, "restoreInk");
    /** Puts back every scroll container the probe moved, and the window at the top. */
    private static final String RESTORE_SCROLL = ProbeScripts.method(KEY, "restoreScroll");

    private final JsonMapper json;

    /** Spring passes in the JsonMapper that Spring Boot configures for Jackson. */
    public ContrastProbe(JsonMapper json) {
        this.json = json;
    }

    /** Part 1 on its own: the ink of every text element, without touching the ground. */
    public InkReport measureInk(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            return measureInk(world);
        }
    }

    private InkReport measureInk(ProbeWorld world) {
        world.evaluate(INSTALL);
        // evaluate returns plain Java maps, lists, strings and numbers.
        // convertValue maps them onto the records, field by field.
        return json.convertValue(world.evaluate(MEASURE_INK), InkReport.class);
    }

    public ContrastReport measure(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            return measure(page, world);
        }
    }

    /** Measures in {@code world}, which keeps the probe's state (hidden ink, applied fixes) between calls. */
    private ContrastReport measure(Page page, ProbeWorld world) {
        InkReport ink = measureInk(world);
        ViewportSize viewport = page.viewportSize();
        if (viewport == null) {
            throw new IllegalStateException("Contrast sampling needs a fixed viewport size");
        }

        // LinkedHashMap keeps insertion order, which is document order here.
        Map<Integer, TextInk> pending = new LinkedHashMap<>();
        ink.texts().forEach(text -> pending.put(text.index(), text));
        Map<Integer, TextContrast> measured = new TreeMap<>();
        List<SkippedText> skipped = new ArrayList<>(ink.skipped());
        Set<Integer> scrolledTo = new HashSet<>();
        int screenshots = 0;

        world.evaluate(HIDE_INK);
        try {
            while (!pending.isEmpty()) {
                List<GlyphBox> visible = glyphBoxes(world, pending.keySet()).stream()
                        .filter(GlyphBox::inViewport)
                        .toList();
                if (!visible.isEmpty()) {
                    if (screenshots == MAX_SCREENSHOTS) {
                        break;
                    }
                    BufferedImage ground = screenshot(page, viewport);
                    screenshots++;
                    for (GlyphBox box : visible) {
                        TextInk text = pending.remove(box.index());
                        Optional<GroundSample> sample = GroundSampler.sample(ground, box.rects(), text.ink());
                        if (sample.isPresent()) {
                            measured.put(text.index(), judge(text, sample.get()));
                        } else {
                            skipped.add(new SkippedText(text.selector(), text.text(), SkipReason.NO_GROUND_PIXELS));
                        }
                    }
                    continue;
                }
                // Nothing measurable here: scroll to the first text not yet tried.
                Optional<Integer> next = pending.keySet().stream().filter(i -> !scrolledTo.contains(i)).findFirst();
                if (next.isEmpty()) {
                    break;
                }
                scrolledTo.add(next.get());
                world.evaluate(SCROLL_TO_TEXT, next.get());
            }
        } finally {
            world.evaluate(SHOW_INK);
            world.evaluate(RESTORE_SCROLL);
        }

        for (TextInk text : pending.values()) {
            SkipReason reason = scrolledTo.contains(text.index())
                    ? SkipReason.OBSCURED_OR_OFFSCREEN
                    : SkipReason.SCAN_LIMIT_REACHED;
            skipped.add(new SkippedText(text.selector(), text.text(), reason));
        }

        return new ContrastReport(
                new Conditions(viewport.width, viewport.height, screenshots),
                List.copyOf(measured.values()),
                skipped,
                ink.limitations());
    }

    /**
     * Measures the page again with the given styles applied, then removes them, leaving the
     * page as it was. Used to verify proposed fixes in the real page before showing them.
     */
    public ContrastReport measureWith(Page page, List<InkOverride> overrides) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate(INSTALL);
            world.evaluate(OVERRIDE_INK, json.convertValue(overrides, Object.class));
            try {
                return measure(page, world);
            } finally {
                world.evaluate(RESTORE_INK);
            }
        }
    }

    private List<GlyphBox> glyphBoxes(ProbeWorld world, Set<Integer> indices) {
        Object raw = world.evaluate(GLYPH_BOXES, new ArrayList<>(indices));
        // TypeReference tells Jackson the full generic type, List<GlyphBox>, which Java
        // otherwise forgets at run time ("type erasure").
        return json.convertValue(raw, new TypeReference<List<GlyphBox>>() {});
    }

    private static BufferedImage screenshot(Page page, ViewportSize viewport) {
        byte[] png = page.screenshot(new Page.ScreenshotOptions()
                .setAnimations(ScreenshotAnimations.DISABLED)
                .setCaret(ScreenshotCaret.HIDE));
        BufferedImage image;
        try {
            image = ImageIO.read(new ByteArrayInputStream(png));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
        if (image.getWidth() != viewport.width || image.getHeight() != viewport.height) {
            throw new IllegalStateException("Screenshot is " + image.getWidth() + "x" + image.getHeight()
                    + " but the viewport is " + viewport.width + "x" + viewport.height
                    + "; ground sampling assumes one screenshot pixel per CSS pixel (device scale factor 1)");
        }
        return image;
    }

    private static TextContrast judge(TextInk text, GroundSample sample) {
        boolean large = ContrastMath.isLargeText(text.fontSizePx(), text.fontWeight());
        List<Caution> cautions = new ArrayList<>(text.cautions());
        if (sample.bestRatio() / sample.worstRatio() > NON_UNIFORM_SPREAD) {
            cautions.add(Caution.NON_UNIFORM_GROUND);
        }
        return new TextContrast(
                text.selector(),
                text.text(),
                text.fontSizePx(),
                text.fontWeight(),
                large,
                text.opacity(),
                text.inkProperty(),
                text.ink(),
                sample.worstGround(),
                sample.worstRatio(),
                sample.bestRatio(),
                sample.pixels(),
                Requirement.of(ContrastMath.requiredAa(large), sample.worstRatio()),
                Requirement.of(ContrastMath.requiredAaa(large), sample.worstRatio()),
                text.exemption(),
                List.copyOf(cautions));
    }
}
