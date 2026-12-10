package dev.probe.pages;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Which other pages a check scans, picked from a site's sitemap (or its menu): one per section
 * (the first part of the path), the shallowest first, never the page the check started from.
 */
class PagePickerTest {

    private static final URI HOME = URI.create("https://example.com/");

    /** The picker's answer as plain strings, so a failure prints readably. */
    private static List<String> pick(URI start, int count, String... candidates) {
        return PagePicker.pick(start, List.of(candidates), count).stream().map(URI::toString).toList();
    }

    @Test
    void takesOnePagePerSectionTheShallowestOne() {
        assertThat(pick(HOME, 4,
                "https://example.com/blog/2019/an-old-post/",
                "https://example.com/blog/",
                "https://example.com/about/",
                "https://example.com/about/team/",
                "https://example.com/contact/",
                "https://example.com/pricing/"))
                .containsExactly(
                        "https://example.com/blog/",
                        "https://example.com/about/",
                        "https://example.com/contact/",
                        "https://example.com/pricing/");
    }

    @Test
    void neverReturnsMoreThanAskedFor() {
        assertThat(pick(HOME, 2,
                "https://example.com/a/", "https://example.com/b/", "https://example.com/c/"))
                .containsExactly("https://example.com/a/", "https://example.com/b/");
    }

    @Test
    void withMoreSectionsThanPagesPrefersSectionsThatHaveATopLevelPage() {
        // /archive/ has only deep pages; the other sections each have a page one level down.
        assertThat(pick(HOME, 3,
                "https://example.com/archive/2010/01/post/",
                "https://example.com/about/",
                "https://example.com/shop/",
                "https://example.com/help/"))
                .containsExactly(
                        "https://example.com/about/",
                        "https://example.com/shop/",
                        "https://example.com/help/");
    }

    @Test
    void withFewerSectionsThanPagesTakesTheNextShallowestFromEach() {
        assertThat(pick(HOME, 4,
                "https://example.com/blog/a-long-way/down/here/",
                "https://example.com/blog/",
                "https://example.com/blog/first-post/",
                "https://example.com/docs/",
                "https://example.com/docs/install/"))
                .containsExactly(
                        "https://example.com/blog/",
                        "https://example.com/docs/",
                        "https://example.com/blog/first-post/",
                        "https://example.com/docs/install/");
    }

    @Test
    void staysOnTheSameSiteWithOrWithoutWww() {
        assertThat(pick(HOME, 4,
                "https://www.example.com/about/",
                "https://other.example/contact/",
                "https://shop.example.com/cart/",
                "https://example.com:8443/admin/",
                "https://example.org/about-us/"))
                .containsExactly("https://www.example.com/about/");
    }

    @Test
    void skipsTheStartingPageAndRepeats() {
        assertThat(pick(URI.create("https://example.com/about/"), 4,
                "https://example.com/about/",
                "https://example.com/about",
                "https://example.com/about/#team",
                "https://example.com/contact",
                "https://example.com/contact/"))
                .containsExactly("https://example.com/contact");
    }

    @Test
    void skipsFilesAddressesThatAreNotWebPagesAndNonsense() {
        assertThat(pick(HOME, 4,
                "https://example.com/brochure.pdf",
                "https://example.com/images/logo.png",
                "https://example.com/sitemap-posts.xml",
                "mailto:hello@example.com",
                "ftp://example.com/files/",
                "not a url at all",
                "",
                "https://example.com/about.html",
                "https://example.com/team.php"))
                .containsExactly("https://example.com/about.html", "https://example.com/team.php");
    }

    @Test
    void keepsTheSitemapsOrderBetweenEquallyShallowSections() {
        assertThat(pick(HOME, 4,
                "https://example.com/zebra/", "https://example.com/apple/", "https://example.com/mango/"))
                .containsExactly(
                        "https://example.com/zebra/", "https://example.com/apple/", "https://example.com/mango/");
    }

    @Test
    void pagesAtTheTopLevelShareOneSection() {
        // WordPress without pretty links: every page is "/" with a query, so all are one section.
        assertThat(pick(HOME, 4,
                "https://example.com/?page_id=2",
                "https://example.com/?page_id=7",
                "https://example.com/blog/"))
                .containsExactly(
                        "https://example.com/?page_id=2",
                        "https://example.com/blog/",
                        "https://example.com/?page_id=7");
    }

    @Test
    void anEmptySitemapGivesNothing() {
        assertThat(pick(HOME, 4)).isEmpty();
    }

    @Test
    void askingForNoPagesGivesNothing() {
        assertThat(pick(HOME, 0, "https://example.com/about/")).isEmpty();
    }
}
