package dev.probe.worker;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import dev.probe.browser.LoggedUrl;
import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.Checks;
import dev.probe.pages.PagePicker;
import dev.probe.probes.pages.SitePagesProbe;
import java.net.URI;
import java.net.URISyntaxException;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.function.BooleanSupplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * A check's other pages, found by the worker that scans its first: read from the first page while
 * it is open ({@link #read}), then picked, checked and queued as that page's result is stored
 * ({@link #finish}). The sitemap's pages come first; the menu's only when the sitemap gives none.
 *
 * <p>Each picked address passes {@link UrlGuard#check} before it is queued, as a submitted one
 * does, and is checked again when its own worker claims it. Each counts as one scan against the
 * site's and everyone's limits, as a submitted page does ({@link Checks#finishFirstPage}).
 */
@Component
@Profile("worker")
public class CheckPages {

    private static final Logger log = LoggerFactory.getLogger(CheckPages.class);


    private final SitePagesProbe probe;
    private final Checks checks;
    private final UrlGuard guard;
    private final Checks.Limits limits;

    public CheckPages(SitePagesProbe probe, Checks checks, UrlGuard guard,
            @Value("${probe.api.site-limit.daily-max}") int perSitePerDay,
            @Value("${probe.api.daily-limit}") int everyonePerDay,
            @Value("${probe.api.monthly-limit}") int everyonePerMonth,
            @Value("${probe.api.monthly-worker-time}") Duration workerTimePerMonth) {
        this.probe = probe;
        this.checks = checks;
        this.guard = guard;
        this.limits = new Checks.Limits(perSitePerDay, everyonePerDay, everyonePerMonth, workerTimePerMonth.toSeconds());
    }

    /**
     * The site's other pages as the open page finds them, or null when the read failed: that
     * fails nothing, as the page's own report is already made.
     */
    SitePagesProbe.Found read(Page page) {
        try {
            return probe.read(page);
        } catch (PlaywrightException e) {
            log.warn("Couldn't read the other pages of {}: {}", LoggedUrl.of(page.url()), e.getMessage());
            return null;
        }
    }

    /**
     * Stores the first page's result with {@code store} and queues the pages picked from what
     * {@code found} lists, in one transaction.
     *
     * @param scanned the address the first page was scanned at, used when {@code found} has no page address
     * @return whether the result was stored: false when the claim was lost to another worker
     */
    boolean finish(AuditJobs.Claim claim, URI scanned, SitePagesProbe.Found found, BooleanSupplier store) {
        Choice choice = choose(guard, scanned, found, claim.checkPages() - 1);
        return checks.finishFirstPage(claim, store, choice.pages(), choice.foundIn(), limits);
    }

    /** The pages to queue, in order, and where they came from. */
    record Choice(List<URI> pages, Checks.FoundIn foundIn) {}

    /**
     * Up to {@code wanted} pages from what {@code found} lists: the sitemap's, or the menu's when
     * the sitemap gives none. {@code found} is null when the site was never read (no time left,
     * or the read failed): then nothing is queued, and the check says so rather than claiming
     * the site has no other pages.
     */
    static Choice choose(UrlGuard guard, URI scanned, SitePagesProbe.Found found, int wanted) {
        if (found == null) {
            return new Choice(List.of(), Checks.FoundIn.UNREAD);
        }
        URI start = startOf(found.page(), scanned);
        // Neither the address scanned nor where it ended up is queued again.
        List<URI> already = List.of(UrlGuard.normalise(scanned), UrlGuard.normalise(start));
        List<URI> pages = allowed(guard, PagePicker.pick(start, found.sitemap(), found.sitemap().size()), wanted, already);
        if (!pages.isEmpty()) {
            return new Choice(pages, Checks.FoundIn.SITEMAP);
        }
        pages = allowed(guard, PagePicker.pick(start, found.menu(), found.menu().size()), wanted, already);
        return new Choice(pages, pages.isEmpty() ? Checks.FoundIn.NONE : Checks.FoundIn.MENU);
    }

    /**
     * Where the page was when it was read, or {@code scanned} when that isn't an http(s) address
     * Java can read: a browser leaves characters such as | and { unescaped in a query, and a page
     * can move itself to about:blank. The page's own report must never be lost over it.
     */
    static URI startOf(String page, URI scanned) {
        if (page == null) {
            return scanned;
        }
        try {
            URI uri = new URI(page);
            String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.ROOT);
            return (scheme.equals("http") || scheme.equals("https")) && uri.getHost() != null ? uri : scanned;
        } catch (URISyntaxException notReadable) {
            return scanned;
        }
    }

    /** The first {@code wanted} of {@code picked} the URL guard allows, in its normal form, leaving out {@code already}. */
    private static List<URI> allowed(UrlGuard guard, List<URI> picked, int wanted, List<URI> already) {
        List<URI> allowed = new ArrayList<>();
        for (URI page : picked) {
            if (allowed.size() == wanted) {
                break;
            }
            try {
                URI normal = guard.check(page.toString());
                if (!allowed.contains(normal) && !already.contains(normal)) {
                    allowed.add(normal);
                }
            } catch (UrlGuard.Rejected e) {
                // Not scannable (a private address, a port other than 80 or 443): the next one is
                // tried. Only the reason is logged: the address's path can carry personal data.
                log.info("Skipped a page of the check: {}", e.reason().code());
            }
        }
        return allowed;
    }
}
