package dev.probe.probes.pages;

import static org.assertj.core.api.Assertions.assertThat;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.Route;
import dev.probe.browser.PageLoader;
import dev.probe.probes.ProbeWorld;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;

/**
 * The pages probe (probes/pages.js) on its self-test page (probes/selftest/pages.html), served at
 * http://site.test/ with the site's robots.txt and sitemaps answered by the test, case by case.
 * Anything the test doesn't answer is a 404, as a site without that file would answer.
 */
class SitePagesProbeTest {

    private static final String SITE = "http://site.test";
    private static final String PAGE = SITE + "/";
    /** A file whose request is never answered. */
    private static final String HANGS = "(hangs)";
    private static final SitePagesProbe PROBE = new SitePagesProbe(JsonMapper.builder().build());

    private static String selfTestPage() {
        try (InputStream in = SitePagesProbeTest.class.getResourceAsStream("/probes/selftest/pages.html")) {
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    private static String urlset(String... locs) {
        StringBuilder xml = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8"?>
                <urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
                """);
        for (String loc : locs) {
            xml.append("  <url><loc> ").append(loc).append(" </loc><lastmod>2026-01-01</lastmod></url>\n");
        }
        return xml.append("</urlset>\n").toString();
    }

    private static String index(String... sitemaps) {
        StringBuilder xml = new StringBuilder("""
                <?xml version="1.0" encoding="UTF-8"?>
                <sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
                """);
        for (String sitemap : sitemaps) {
            xml.append("  <sitemap><loc>").append(sitemap).append("</loc></sitemap>\n");
        }
        return xml.append("</sitemapindex>\n").toString();
    }

    /** What the probe found on the self-test page with these files on the site, and every address requested. */
    private record Run(SitePagesProbe.Found found, Set<String> requested) {}

    private static Run read(Map<String, String> files) {
        Map<String, String> site = new HashMap<>(files);
        site.put(PAGE, selfTestPage());
        Set<String> requested = ConcurrentHashMap.newKeySet();
        SitePagesProbe.Found found = new PageLoader().withPage(URI.create("about:blank"), page -> {
            page.context().route(url -> true, route -> answer(route, site, requested));
            page.navigate(PAGE);
            return PROBE.read(page);
        });
        return new Run(found, requested);
    }

    private static void answer(Route route, Map<String, String> site, Set<String> requested) {
        String url = route.request().url();
        requested.add(url);
        String body = site.get(url);
        if (HANGS.equals(body)) {
            // Never answered: the request stays open until the page gives up on it.
            return;
        }
        if (body == null) {
            route.fulfill(new Route.FulfillOptions().setStatus(404).setBody("Not found"));
        } else {
            route.fulfill(new Route.FulfillOptions()
                    .setContentType(url.endsWith(".xml") ? "application/xml" : url.endsWith(".txt") ? "text/plain" : "text/html")
                    .setBody(body));
        }
    }

    @Test
    void readsTheSitemapAtTheUsualAddressWhenRobotsNamesNone() {
        Run run = read(Map.of(SITE + "/sitemap.xml", urlset(SITE + "/", SITE + "/about/", SITE + "/blog/")));
        assertThat(run.found().page()).isEqualTo(PAGE);
        assertThat(run.found().sitemap()).containsExactly(SITE + "/", SITE + "/about/", SITE + "/blog/");
        assertThat(run.found().sitemapAddress()).isEqualTo(SITE + "/sitemap.xml");
    }

    @Test
    void readsTheSitemapRobotsNames() {
        Run run = read(Map.of(
                SITE + "/robots.txt", "User-agent: *\nDisallow: /admin/\n\nSITEMAP:  " + SITE + "/maps/pages.xml\r\n",
                SITE + "/maps/pages.xml", urlset(SITE + "/contact/"),
                SITE + "/sitemap.xml", urlset(SITE + "/not-this-one/")));
        assertThat(run.found().sitemap()).containsExactly(SITE + "/contact/");
        assertThat(run.found().sitemapAddress()).isEqualTo(SITE + "/maps/pages.xml");
    }

    @Test
    void movesOnWhenTheFirstSitemapRobotsNamesIsMissingOrEmpty() {
        Run run = read(Map.of(
                SITE + "/robots.txt", "Sitemap: /gone.xml\nSitemap: /empty.xml\nSitemap: /real.xml\n",
                SITE + "/empty.xml", urlset(),
                SITE + "/real.xml", urlset(SITE + "/real/")));
        assertThat(run.found().sitemap()).containsExactly(SITE + "/real/");
        assertThat(run.found().sitemapAddress()).isEqualTo(SITE + "/real.xml");
    }

    @Test
    void neverFetchesASitemapOnAnotherSite() {
        Run run = read(Map.of(
                SITE + "/robots.txt", "Sitemap: https://elsewhere.test/sitemap.xml\n",
                "https://elsewhere.test/sitemap.xml", urlset(SITE + "/from-elsewhere/")));
        assertThat(run.found().sitemap()).isEmpty();
        assertThat(run.found().sitemapAddress()).isNull();
        assertThat(run.requested()).noneMatch(url -> url.startsWith("https://elsewhere.test/"));
    }

    @Test
    void followsAnIndexOneLevelDownToItsFirstFiveSitemaps() {
        Map<String, String> files = new HashMap<>();
        files.put(SITE + "/sitemap.xml", index(SITE + "/post-sitemap.xml", SITE + "/page-sitemap.xml",
                SITE + "/nested-index.xml", "https://elsewhere.test/x.xml", SITE + "/four.xml", SITE + "/five.xml",
                SITE + "/six.xml"));
        files.put(SITE + "/post-sitemap.xml", urlset(SITE + "/blog/one/", SITE + "/blog/two/"));
        files.put(SITE + "/page-sitemap.xml", urlset(SITE + "/about/"));
        files.put(SITE + "/nested-index.xml", index(SITE + "/deeper.xml"));
        files.put(SITE + "/deeper.xml", urlset(SITE + "/too-deep/"));
        files.put(SITE + "/four.xml", urlset(SITE + "/four/"));
        files.put(SITE + "/five.xml", urlset(SITE + "/five/"));
        files.put(SITE + "/six.xml", urlset(SITE + "/six/"));
        Run run = read(files);
        // The other site's sitemap is skipped, not counted as one of the five.
        assertThat(run.found().sitemap()).containsExactly(
                SITE + "/blog/one/", SITE + "/blog/two/", SITE + "/about/", SITE + "/four/", SITE + "/five/");
        assertThat(run.requested()).doesNotContain(SITE + "/deeper.xml", SITE + "/six.xml");
    }

    @Test
    void skipsWhatIsNotASitemap() {
        Run run = read(Map.of(
                SITE + "/robots.txt", "Sitemap: /broken.xml\nSitemap: /html.xml\nSitemap: /other-ns.xml\nSitemap: /ok.xml\n",
                SITE + "/broken.xml", "<urlset><url><loc>" + SITE + "/half",
                SITE + "/html.xml", "<!doctype html><title>Not found</title>",
                SITE + "/other-ns.xml", "<urlset xmlns=\"urn:something-else\"><url><loc>" + SITE + "/x/</loc></url></urlset>",
                SITE + "/ok.xml", urlset(SITE + "/ok/")));
        assertThat(run.found().sitemap()).containsExactly(SITE + "/ok/");
    }

    @Test
    void dropsASitemapOverOneMegabyte() {
        String big = urlset(SITE + "/big/") + "<!--" + "x".repeat(1024 * 1024) + "-->";
        Run run = read(Map.of(SITE + "/robots.txt", "Sitemap: /big.xml\nSitemap: /small.xml\n",
                SITE + "/big.xml", big, SITE + "/small.xml", urlset(SITE + "/small/")));
        assertThat(run.found().sitemap()).containsExactly(SITE + "/small/");
    }

    @Test
    void givesUpOnASlowFileAfterTenSecondsAndOnTheWholeReadAfterTwenty() {
        long started = System.nanoTime();
        Run run = read(Map.of(SITE + "/robots.txt", "Sitemap: /slow-1.xml\nSitemap: /slow-2.xml\nSitemap: /slow-3.xml\nSitemap: /ok.xml\n",
                SITE + "/slow-1.xml", HANGS, SITE + "/slow-2.xml", HANGS, SITE + "/slow-3.xml", HANGS,
                SITE + "/ok.xml", urlset(SITE + "/ok/")));
        Duration took = Duration.ofNanos(System.nanoTime() - started);
        // Two slow files use up the read's 20 seconds, so the third and the good one are never asked for.
        assertThat(run.found().sitemap()).isEmpty();
        assertThat(run.requested()).contains(SITE + "/slow-2.xml").doesNotContain(SITE + "/slow-3.xml", SITE + "/ok.xml");
        assertThat(took).isBetween(Duration.ofSeconds(19), Duration.ofSeconds(30));
    }

    @Test
    void listsAtMostTwoThousandAddresses() {
        String[] many = new String[2500];
        for (int i = 0; i < many.length; i++) {
            many[i] = SITE + "/p/" + i + "/";
        }
        Run run = read(Map.of(SITE + "/sitemap.xml", urlset(many)));
        assertThat(run.found().sitemap()).hasSize(2000).startsWith(SITE + "/p/0/");
    }

    @Test
    void listsAtMostTwoThousandMenuLinks() {
        StringBuilder menu = new StringBuilder("<!doctype html><title>Menu</title><nav>");
        for (int i = 0; i < 2500; i++) {
            menu.append("<a href=\"/m/").append(i).append("/\">").append(i).append("</a>");
        }
        String html = menu.append("</nav>").toString();
        SitePagesProbe.Found found = new PageLoader().withPage(URI.create("about:blank"), page -> {
            page.context().route(url -> true, route -> answer(route, Map.of(PAGE, html), ConcurrentHashMap.newKeySet()));
            page.navigate(PAGE);
            return PROBE.read(page);
        });
        assertThat(found.menu()).hasSize(2000).startsWith(SITE + "/m/0/").endsWith(SITE + "/m/1999/");
    }

    @Test
    void withNoSitemapFindsNothingThere() {
        Run run = read(Map.of());
        assertThat(run.found().sitemap()).isEmpty();
        assertThat(run.found().sitemapAddress()).isNull();
        assertThat(run.requested()).contains(SITE + "/robots.txt", SITE + "/sitemap.xml");
    }

    @Test
    void aPageCannotPutWordsInTheProbesMouth() {
        // The page's own scripts put a fake under the probe's key and replace fetch and the XML
        // parser in their world. The probe runs in Probe's own world, so it never meets any of them.
        String tampering = """
                <!doctype html><title>Tamper</title>
                <script>
                  window[Symbol.for('probe.pages')] = { read: async () => ({ sitemap: ['http://site.test/fake/'],
                      sitemapAddress: 'http://site.test/fake.xml', menu: [] }) };
                  window.fetch = async () => new Response('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
                      + '<url><loc>http://site.test/lie/</loc></url></urlset>');
                  window.DOMParser = class { parseFromString() { throw new Error('tampered'); } };
                </script>
                <nav><a href="/about/">About</a></nav>
                """;
        SitePagesProbe.Found found = new PageLoader().withPage(URI.create("about:blank"), page -> {
            page.context().route(url -> true, route -> answer(route,
                    Map.of(PAGE, tampering, SITE + "/sitemap.xml", urlset(SITE + "/real/")), ConcurrentHashMap.newKeySet()));
            page.navigate(PAGE);
            return PROBE.read(page);
        });
        assertThat(found.sitemap()).containsExactly(SITE + "/real/");
        assertThat(found.menu()).containsExactly(SITE + "/about/");
    }

    /** The links the self-test page says are, or aren't, in its menus. */
    private static final String EXPECTED_MENU = """
            () => [...document.querySelectorAll('[data-expect-menu]')].map((link) => ({
              href: link.href, expected: link.dataset.expectMenu === 'true', name: link.textContent.trim(),
            }))
            """;

    @Test
    void findsTheLinksInTheMenusOnTheSelfTestPage() {
        record Case(String href, boolean expected, String name) {}
        List<Case> cases = new PageLoader().withPage(URI.create("about:blank"), (Page page) -> {
            page.context().route(url -> true, route -> answer(route, Map.of(PAGE, selfTestPage()), ConcurrentHashMap.newKeySet()));
            page.navigate(PAGE);
            try (ProbeWorld world = ProbeWorld.open(page)) {
                return JsonMapper.builder().build().convertValue(world.evaluate(EXPECTED_MENU),
                        JsonMapper.builder().build().getTypeFactory().constructCollectionType(List.class, Case.class));
            }
        });
        List<String> menu = read(Map.of()).found().menu();
        assertThat(cases).isNotEmpty();
        for (Case c : cases) {
            if (c.expected()) {
                assertThat(menu).as(c.name()).contains(c.href());
            } else if (c.href() != null && !c.href().isEmpty()) {
                assertThat(menu).as(c.name()).doesNotContain(c.href());
            }
        }
        // In page order, each once, with nothing the page doesn't expect.
        assertThat(menu).containsExactly(PAGE, SITE + "/about/", SITE + "/blog/", SITE + "/shop/",
                "https://other.test/partner/", SITE + "/privacy/");
    }
}
