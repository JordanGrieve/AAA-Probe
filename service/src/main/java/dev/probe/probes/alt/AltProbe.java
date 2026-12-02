package dev.probe.probes.alt;

import com.microsoft.playwright.Page;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/** Reads every picture shown on the page with its alt text and the text around it. It only reads. */
@Component
public class AltProbe {

    private static final String KEY = "probe.alt";
    private static final String INSTALL = ProbeScripts.installer("alt.js", KEY);
    private static final String READ = ProbeScripts.method(KEY, "read");

    private final JsonMapper json;

    public AltProbe(JsonMapper json) {
        this.json = json;
    }

    /**
     * One picture shown on the page.
     *
     * @param alt its alt attribute, or null when it has none (axe-core's image-alt reports that)
     * @param width its width on screen, in CSS pixels
     * @param height its height on screen, in CSS pixels
     * @param linkText the text of the link or button it is in, without the picture; empty if none
     * @param caption its figure's caption; empty if none
     * @param besideText the first text right beside it in its parent; empty if none, or in a link
     */
    public record Image(String selector, String html, String alt, int width, int height, String linkText,
            String caption, String besideText) {}

    /** What one read returns. */
    public record Read(List<Image> images) {}

    public List<Image> read(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate(INSTALL);
            return json.convertValue(world.evaluate(READ), Read.class).images();
        }
    }
}
