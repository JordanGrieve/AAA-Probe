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
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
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
        } catch (RuntimeException e) {
            // An answer that isn't what the probe promises. Its message can quote the page, so
            // only its kind is logged.
            log.warn("Couldn't understand the other pages of {}: {}", LoggedUrl.of(page.url()), e.getClass().getName());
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
        // Neither the address scanned nor where it ended up is queued again, however written.
        List<String> already = List.of(pageKey(scanned), pageKey(start));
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

    /**
     * How many picked pages the URL guard may refuse before no more are tried. Each try can be a
     * DNS lookup, made before the first page's report is stored, and a site writes its own
     * sitemap: it could list thousands of paths on a name that resolves to a private address.
     */
    static final int MAX_REFUSED = 10;

    /**
     * The first {@code wanted} of {@code picked} the URL guard allows, in its normal form, leaving
     * out the pages in {@code already} (by {@link #pageKey}) and stopping after {@link #MAX_REFUSED}
     * refusals.
     */
    private static List<URI> allowed(UrlGuard guard, List<URI> picked, int wanted, List<String> already) {
        List<URI> allowed = new ArrayList<>();
        Set<String> seen = new HashSet<>(already);
        int refused = 0;
        for (URI page : picked) {
            if (allowed.size() == wanted || refused == MAX_REFUSED) {
                break;
            }
            if (!seen.add(pageKey(page))) {
                continue;
            }
            try {
                allowed.add(guard.check(page.toString()));
            } catch (UrlGuard.Rejected e) {
                // Not scannable (a private address, a port other than 80 or 443): the next one is
                // tried. Only the reason is logged: the address's path can carry personal data.
                refused++;
                log.info("Skipped a page of the check: {}", e.reason().code());
            }
        }
        return allowed;
    }

    /**
     * What makes two addresses the same page, as {@code PagePicker} counts them: the host in lower
     * case without {@code www.}, the port, the path without a closing slash, and the query.
     */
    static String pageKey(URI uri) {
        URI normal = UrlGuard.normalise(uri);
        String host = normal.getHost().startsWith("www.") ? normal.getHost().substring(4) : normal.getHost();
        String path = normal.getRawPath();
        if (path.length() > 1 && path.endsWith("/")) {
            path = path.substring(0, path.length() - 1);
        }
        return host + ":" + normal.getPort() + path + (normal.getRawQuery() == null ? "" : "?" + normal.getRawQuery());
    }
}
