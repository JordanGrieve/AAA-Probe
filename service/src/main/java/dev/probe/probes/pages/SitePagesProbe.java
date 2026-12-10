package dev.probe.probes.pages;

import com.microsoft.playwright.Page;
import dev.probe.probes.ProbeScripts;
import dev.probe.probes.ProbeWorld;
import java.util.List;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Finds the addresses of a site's other pages from inside one of its pages: the ones its sitemap
 * lists, and the links in its menus. For a check that scans more than one page; which of them it
 * scans is {@code pages.PagePicker}'s choice. It judges nothing and changes nothing on the page.
 *
 * <p>The sitemap is fetched by the page itself (probes/pages.js), so in the hosted scanner each
 * fetch, and each redirect, passes the same request checks and egress proxy as the page's own
 * requests, and counts against its request limit. Nothing here makes a request of its own.
 */
@Component
public class SitePagesProbe {

    private static final String KEY = "probe.pages";
    private static final String INSTALL = ProbeScripts.installer("pages.js", KEY);
    private static final String READ = ProbeScripts.method(KEY, "read");

    private final JsonMapper json;

    public SitePagesProbe(JsonMapper json) {
        this.json = json;
    }

    /**
     * @param page the page's own address when it was read, after any redirects
     * @param sitemap the page addresses the sitemap lists, in its order; empty when there is none
     * @param sitemapAddress where they were read, or null when no sitemap was found
     * @param menu the links in the page's navigation landmarks and banner, absolute, in page order
     */
    public record Found(String page, List<String> sitemap, String sitemapAddress, List<String> menu) {}

    public Found read(Page page) {
        try (ProbeWorld world = ProbeWorld.open(page)) {
            world.evaluate(INSTALL);
            return json.convertValue(world.evaluate(READ), Found.class);
        }
    }
}
