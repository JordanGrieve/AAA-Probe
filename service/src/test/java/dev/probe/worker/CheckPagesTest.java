package dev.probe.worker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.probe.guard.UrlGuard;
import dev.probe.jobs.Checks;
import dev.probe.probes.pages.SitePagesProbe;
import com.microsoft.playwright.Page;
import java.net.InetAddress;
import java.net.URI;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * Which of the pages a site lists a check queues, before anything touches the database: picked,
 * passed through the URL guard, and never the first page again. DNS is a stub: example.com is a
 * public address, and www.example.com (the same site to the picker) a private one.
 */
class CheckPagesTest {

    private static final URI SCANNED = URI.create("https://example.com/");

    private static final UrlGuard GUARD = new UrlGuard(CheckPagesTest::resolve);

    private static InetAddress[] resolve(String host) throws UnknownHostException {
        byte[] address = switch (host) {
            case "example.com" -> new byte[] {93, (byte) 184, (byte) 215, 14};
            case "www.example.com" -> new byte[] {10, 0, 0, 1};
            default -> throw new UnknownHostException(host);
        };
        return new InetAddress[] {InetAddress.getByAddress(host, address)};
    }

    private static SitePagesProbe.Found found(String page, List<String> sitemap, List<String> menu) {
        return new SitePagesProbe.Found(page, sitemap, sitemap.isEmpty() ? null : "https://example.com/sitemap.xml", menu);
    }

    private static List<String> chosen(CheckPages.Choice choice) {
        return choice.pages().stream().map(URI::toString).toList();
    }

    /** The page's own report is already made by then: nothing its site's pages hold may lose it. */
    @Test
    void anUnreadableAnswerFromTheProbeCountsAsUnreadNotAsAFailedScan() {
        SitePagesProbe odd = new SitePagesProbe(null) {
            @Override
            public SitePagesProbe.Found read(Page page) {
                throw new IllegalArgumentException("Cannot deserialize value of type String from Object value");
            }
        };
        Page page = mock(Page.class);
        when(page.url()).thenReturn("https://example.com/");

        assertThat(new CheckPages(odd, null, GUARD, 10, 150, 2000, Duration.ofHours(20)).read(page)).isNull();
    }

    @Test
    void takesTheSitemapsPagesThatTheGuardAllows() {
        CheckPages.Choice choice = CheckPages.choose(GUARD, SCANNED, found("https://example.com/", List.of(
                "https://www.example.com/private/",
                "https://example.com/" + "x".repeat(2100),
                "https://example.com/about/",
                "https://example.com/blog/",
                "https://example.com/shop/",
                "https://example.com/help/",
                "https://example.com/more/"), List.of()), 4);

        // The private address and the address too long to scan are refused by the guard, and the
        // next pages take their places.
        assertThat(chosen(choice)).containsExactly("https://example.com/about/", "https://example.com/blog/",
                "https://example.com/shop/", "https://example.com/help/");
        assertThat(choice.foundIn()).isEqualTo(Checks.FoundIn.SITEMAP);
    }

    @Test
    void fallsBackToTheMenuWhenTheSitemapGivesNothing() {
        CheckPages.Choice choice = CheckPages.choose(GUARD, SCANNED, found("https://example.com/",
                List.of("https://www.example.com/only-private/"),
                List.of("https://example.com/", "https://example.com/contact/", "https://other.example/x/")), 4);

        assertThat(chosen(choice)).containsExactly("https://example.com/contact/");
        assertThat(choice.foundIn()).isEqualTo(Checks.FoundIn.MENU);
    }

    @Test
    void withNothingToAddSaysSo() {
        CheckPages.Choice choice = CheckPages.choose(GUARD, SCANNED, found("https://example.com/", List.of(), List.of()), 4);
        assertThat(choice.pages()).isEmpty();
        assertThat(choice.foundIn()).isEqualTo(Checks.FoundIn.NONE);
    }

    @Test
    void aSiteNeverReadIsUnreadNotEmpty() {
        CheckPages.Choice choice = CheckPages.choose(GUARD, SCANNED, null, 4);
        assertThat(choice.pages()).isEmpty();
        assertThat(choice.foundIn()).isEqualTo(Checks.FoundIn.UNREAD);
    }

    @Test
    void neitherTheAddressScannedNorWhereItRedirectedIsQueuedAgain() {
        // The page given redirected to /en/: both are already scanned, as one page.
        CheckPages.Choice choice = CheckPages.choose(GUARD, SCANNED, found("https://example.com/en/",
                List.of("https://example.com/", "https://example.com/en/", "https://example.com/en/about/"), List.of()), 4);

        assertThat(chosen(choice)).containsExactly("https://example.com/en/about/");
    }

    @Test
    void theFirstPageWrittenWithoutItsSlashIsStillTheFirstPage() {
        // /foo/ was given and redirected to /en/; the sitemap spells both its own way.
        CheckPages.Choice choice = CheckPages.choose(GUARD, URI.create("https://example.com/foo/"), found("https://example.com/en/",
                List.of("https://example.com/foo", "https://www.example.com/en", "https://example.com/bar/"), List.of()), 4);

        assertThat(chosen(choice)).containsExactly("https://example.com/bar/");
    }

    @Test
    void stopsTryingAfterTenRefusals() {
        List<String> sitemap = new ArrayList<>();
        for (int i = 0; i < 10; i++) {
            sitemap.add("https://www.example.com/private-" + i + "/");
        }
        sitemap.add("https://example.com/public/");
        CheckPages.Choice tooMany = CheckPages.choose(GUARD, SCANNED, found("https://example.com/", sitemap, List.of()), 4);
        // Ten refusals, so the public page after them is never tried.
        assertThat(tooMany.pages()).isEmpty();

        sitemap.removeFirst();
        CheckPages.Choice nine = CheckPages.choose(GUARD, SCANNED, found("https://example.com/", sitemap, List.of()), 4);
        assertThat(chosen(nine)).containsExactly("https://example.com/public/");
    }

    @Test
    void anAddressJavaCannotReadFallsBackToTheOneScanned() {
        // Chromium leaves | and { unescaped in a query; URI refuses them.
        assertThat(CheckPages.startOf("https://example.com/list?q=a|b&t={x}", SCANNED)).isEqualTo(SCANNED);
        assertThat(CheckPages.startOf("about:blank", SCANNED)).isEqualTo(SCANNED);
        assertThat(CheckPages.startOf("data:text/html,hi", SCANNED)).isEqualTo(SCANNED);
        assertThat(CheckPages.startOf(null, SCANNED)).isEqualTo(SCANNED);
        assertThat(CheckPages.startOf("https://example.com/en/", SCANNED)).isEqualTo(URI.create("https://example.com/en/"));

        CheckPages.Choice choice = CheckPages.choose(GUARD, SCANNED, found("about:blank",
                List.of("https://example.com/about/"), List.of()), 4);
        assertThat(chosen(choice)).containsExactly("https://example.com/about/");
    }
}
