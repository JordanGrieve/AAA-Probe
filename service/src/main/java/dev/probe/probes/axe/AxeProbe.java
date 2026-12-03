package dev.probe.probes.axe;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Runs axe-core in a loaded page: the broad discovery pass, next to Probe's own probes.
 *
 * <p>axe-core is vendored (probes/vendor/axe-core), pinned to {@link #AXE_VERSION} and checked
 * against its npm checksum ({@link #AXE_SHA512}) whenever it is loaded. Upgrading it is a deliberate commit: HANDOFF §8 says to
 * treat an engine upgrade as a baseline reset, since results can change.
 *
 * <p>axe-core runs in Probe's own world in each frame ({@link ProbeWorld}), where the page's
 * scripts can't see it, replace it or change the browser functions it calls. Scripts are run
 * through the DevTools protocol, not added as script tags, so a page's Content Security Policy
 * cannot block them and the browser context needs no CSP bypass.
 */
@Component
public class AxeProbe {

    public static final String AXE_VERSION = "4.14.1";
    static final String AXE_FILE = "axe-core/axe.min.js";

    /**
     * SHA-512 of axe.min.js from the axe-core 4.14.1 npm package, whose tarball matched npm's
     * published integrity hash when it was vendored. Changing the file must change this line.
     * Checked each time the file is loaded, not only by AxeProbeTest: the image is built with
     * the tests skipped, and a file that differs must never run in a scanned page.
     */
    public static final String AXE_SHA512 =
            "e63e659f9806d7ae5bd40899043b0871a5062c5442b01b3f1a3edf5eaf50bf5c3a7104a72463293b4ad1b77c661a0d4e40e850dec89de9d6ece70a8c13a9af17";

    /**
     * Every WCAG 2.0, 2.1 and 2.2 rule at A, AA and AAA, including axe's AAA rules that are off
     * by default. No best-practice or experimental rules: Probe reports against WCAG only.
     */
    static final List<String> WCAG_TAGS = List.of("wcag2a", "wcag2aa", "wcag2aaa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa");

    /**
     * Probe's contrast probe owns contrast: it measures pixels and verifies its fixes. axe's
     * contrast rules would add a second, sometimes different, answer for the same text.
     */
    static final List<String> DISABLED_RULES = List.of("color-contrast", "color-contrast-enhanced");

    private static final String KEY = "probe.axe";

    /**
     * Installs this axe unless exactly this version is already there. In Probe's own world only
     * Probe can have put one there: a page's own axe, of whatever version, is in the page's world.
     */
    private static final String INSTALL_AXE = "() => {\n"
            + "if (!(window.axe && window.axe.version === '" + AXE_VERSION + "')) {\n"
            + ProbeScripts.vendored(AXE_FILE, AXE_SHA512) + "\n"
            + "}\n"
            + "return window.axe.version;\n"
            + "}";
    private static final String INSTALL = ProbeScripts.installer("axe.js", KEY);
    private static final String FINISH = ProbeScripts.method(KEY, "finish");

    // axe-core's own API for checking one frame at a time. The top frame's context is the
    // whole document; a child frame's comes from its parent's getFrameContexts.
    private static final String FRAME_CONTEXTS =
            "({ context, options }) => window.axe.utils.getFrameContexts(context ?? document, options)";
    private static final String RUN_PARTIAL =
            "({ context, options }) => window.axe.runPartial(context ?? document, options)";
    private static final String FRAME_ELEMENT = "selector => window.axe.utils.shadowSelect(selector)";

    private final JsonMapper json;

    public AxeProbe(JsonMapper json) {
        this.json = json;
    }

    /**
     * Checks the page and every frame in it, then combines the results.
     *
     * <p>This is the pattern axe-core documents for browser drivers: runPartial in each frame,
     * reached through Playwright, then finishRun once over all of them. It needs no messages
     * between frames, which browsers drop for pages without a real origin (file:) and which a
     * page's own scripts can interfere with.
     */
    public AxeResults run(Page page) {
        Map<String, Object> options = options();
        try (ProbeWorld top = ProbeWorld.open(page)) {
            List<Object> partials = partialsFor(top, null, options);
            int notChecked = (int) partials.stream().filter(Objects::isNull).count();

            top.evaluate(INSTALL);
            Map<String, Object> finish = new HashMap<>();
            finish.put("partials", partials);
            finish.put("options", options);
            Object raw = top.evaluate(FINISH, finish);
            return json.convertValue(raw, AxeResults.class).withFramesNotChecked(notChecked);
        }
    }

    /**
     * This frame's partial result, then its child frames' in axe's order, depth first. A child
     * frame that cannot be reached contributes one null, which finishRun accepts and which is
     * counted as a frame not checked. A failure in the top frame is not caught: without it
     * there is no result.
     */
    private List<Object> partialsFor(ProbeWorld frame, Object context, Map<String, Object> options) {
        frame.evaluate(INSTALL_AXE);
        // HashMap, unlike Map.of, accepts the null context the top frame has.
        Map<String, Object> arg = new HashMap<>();
        arg.put("context", context);
        arg.put("options", options);

        List<Object> partials = new ArrayList<>();
        @SuppressWarnings("unchecked") // evaluate returns plain lists and maps; this is getFrameContexts' shape
        List<Map<String, Object>> children = (List<Map<String, Object>>) frame.evaluate(FRAME_CONTEXTS, arg);
        partials.add(frame.evaluate(RUN_PARTIAL, arg));

        for (Map<String, Object> child : children) {
            try {
                Optional<ProbeWorld> inside = frame.frame(FRAME_ELEMENT, child.get("frameSelector"));
                if (inside.isEmpty()) {
                    partials.add(null);
                } else {
                    partials.addAll(partialsFor(inside.get(), child.get("frameContext"), options));
                }
            } catch (PlaywrightException e) {
                // The frame went away or can't be reached: the report counts it as a frame not
                // checked, so nothing is hidden, and the rest of the page is still checked.
                partials.add(null);
            }
        }
        return partials;
    }

    /** The options for axe.run. Passed as data, so nothing is pasted into a script. */
    static Map<String, Object> options() {
        Map<String, Object> disabled = new LinkedHashMap<>();
        DISABLED_RULES.forEach(rule -> disabled.put(rule, Map.of("enabled", false)));
        return Map.of(
                "runOnly", Map.of("type", "tag", "values", WCAG_TAGS),
                "rules", disabled);
    }
}
