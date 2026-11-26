package dev.probe.browser;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import com.microsoft.playwright.options.LoadState;
import java.time.Duration;
import java.util.Optional;

/**
 * Tells a site's bot check apart from the site's page. Many sites sit behind a service
 * (Cloudflare, Vercel, DataDome, HUMAN, Imperva, AWS WAF, Akamai) that answers a browser it
 * doesn't trust with a check page, such as Cloudflare's "Just a moment...", instead of the site.
 * A headless browser rarely passes. A report on that check would describe the service's page as
 * the site's, so the hosted scan fails as {@code site-blocked} instead (worker.AuditWorker).
 *
 * <p>The scanner never tries to get past a check: it is the site's own decision not to be scanned
 * by machines. The checks it recognises are in {@code bot-check.js}, next to this class.
 */
public final class BotCheckPage {

    /** Long enough for a check that lets the browser through (Cloudflare's takes a few seconds). */
    public static final BotCheckPage DEFAULT = new BotCheckPage(Duration.ofSeconds(10));

    private static final String SCRIPT = PageSettler.readScript("bot-check.js");
    private static final Duration POLL = Duration.ofMillis(500);

    private final Duration patience;

    /** @param patience how long to wait for a check to let the browser through */
    public BotCheckPage(Duration patience) {
        this.patience = patience;
    }

    /** The name of the service whose check the page is now, or empty when it is the site's page. */
    public static Optional<String> shown(Page page) {
        return Optional.ofNullable((String) page.evaluate(SCRIPT));
    }

    /**
     * Gives a check the patience to let the browser through, as some do after a few seconds.
     *
     * @return the service whose check is still showing, or empty once the site's page is loaded
     */
    public Optional<String> waitOut(Page page) {
        long deadline = System.nanoTime() + patience.toNanos();
        Optional<String> service = shown(page);
        while (service.isPresent() && System.nanoTime() < deadline) {
            page.waitForTimeout(POLL.toMillis());
            try {
                service = shown(page);
            } catch (PlaywrightException e) {
                // The check is moving on to the site's page: the old page's script context is
                // gone mid-call. Look again on the next turn.
                continue;
            }
            if (service.isEmpty()) {
                // The site's page took over: let it finish loading, as the first load did.
                page.waitForLoadState(LoadState.LOAD);
                service = shown(page);
            }
        }
        return service;
    }

    /** The page is a bot check, not the site's page. */
    public static final class Shown extends RuntimeException {
        private static final long serialVersionUID = 1L;
        private final String service;

        public Shown(String service) {
            super(service + "'s bot check");
            this.service = service;
        }

        public String service() {
            return service;
        }
    }
}
