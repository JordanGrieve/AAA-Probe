package dev.probe.probes.structure;

import com.microsoft.playwright.Page;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads the page's headings and landmarks as assistive technology gets them, from Chromium's
 * accessibility tree. It only reads: the page is not changed.
 */
@Component
public class StructureProbe {

    private static final String KEY = "probe.structure";
    private static final String INSTALL = ProbeScripts.installer("structure.js", KEY);
    private static final String READ = ProbeScripts.method(KEY, "read");

    private final JsonMapper json;

    public StructureProbe(JsonMapper json) {
        this.json = json;
    }

    /**
     * @param headings the headings shown, in document order
     * @param landmarks the landmark regions, in document order
     * @param outside the outermost blocks of text outside every landmark, when the page has any
     * @param outsideLimited the list of those blocks stopped at its limit
     */
    public record Read(List<Heading> headings, List<Landmark> landmarks, List<Block> outside, boolean outsideLimited) {}

    /** @param text the heading's accessible name: what a screen reader reads for it */
    public record Heading(String selector, String html, int level, String text) {}

    /** @param role the landmark's ARIA role, such as banner or navigation; {@code name} may be empty */
    public record Landmark(String selector, String html, String role, String name) {}

    /** @param text the start of its text */
    public record Block(String selector, String html, String text) {}

    public Read read(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate(INSTALL);
            return json.convertValue(world.evaluate(READ), Read.class);
        }
    }
}
