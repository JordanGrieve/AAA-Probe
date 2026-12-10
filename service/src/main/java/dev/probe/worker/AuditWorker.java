package dev.probe.worker;

import com.microsoft.playwright.PlaywrightException;
import dev.probe.audit.AuditReport;
import dev.probe.audit.PageAudit;
import dev.probe.browser.BotCheckPage;
import dev.probe.browser.LoggedUrl;
import dev.probe.browser.PageLoader;
import dev.probe.browser.RequestGate;
import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.FailureCode;
import dev.probe.probes.pages.SitePagesProbe;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Comparator;
import java.util.Optional;
import java.util.concurrent.Semaphore;
import java.util.function.BooleanSupplier;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Works through the audit queue: claims an audit, runs the same {@link PageAudit} the CLI runs,
 * with a screenshot, and stores the result. {@link #drain()} keeps going until the queue is
 * empty and then returns; it never waits for new work (HANDOFF §5: the worker must exit rather
 * than poll, or the database never pauses).
 */
@Component
@Profile("worker")
public class AuditWorker {

    private static final Logger log = LoggerFactory.getLogger(AuditWorker.class);

    /** The file name the report's evidence section names. The API serves the image at its own URL. */
    static final String SCREENSHOT_NAME = "screenshot.jpg";

    private final AuditJobs jobs;
    private final UrlGuard guard;
    private final PageLoader pageLoader;
    private final PageAudit audit;
    private final JsonMapper json;
    private final Duration timeout;
    /**
     * The per-process cap on browsers ({@code probe.worker.max-browsers}). A semaphore is a
     * counter of permits: each audit takes one before it claims and gives it back when done,
     * so no more than that many browsers run in this process, however many threads drain.
     * The cap across all workers is enforced by {@link AuditJobs#claim()}.
     */
    private final Semaphore browsers;
    private final int maxBrowsers;
    /** Spots a site's bot check, which is scanned as nothing rather than as the site's page. */
    private BotCheckPage botChecks = BotCheckPage.DEFAULT;
    /**
     * Finds and queues a check's other pages when its first is scanned. Null in the constructors
     * for tests, which queue single pages only: a check's first page claimed there fails on it,
     * and is retried, then failed as internal, as any unexpected error is.
     */
    private final CheckPages checkPages;
    /**
     * How much of {@code probe.timeout} must be left after the first page's audit to read the
     * site's other pages from it: the read gives up after 20 seconds (probes/pages.js), and the
     * page's own report must not be lost to the deadline for the sake of the others.
     */
    static final Duration TIME_TO_FIND_PAGES = Duration.ofSeconds(30);

    public AuditWorker(AuditJobs jobs, UrlGuard guard, PageLoader pageLoader, PageAudit audit, JsonMapper json,
            Duration timeout, int maxBrowsers) {
        this(jobs, guard, pageLoader, audit, json, timeout, maxBrowsers, BotCheckPage.DEFAULT);
    }

    /** For tests: how long to wait for a bot check that may let the browser through. */
    public AuditWorker(AuditJobs jobs, UrlGuard guard, PageLoader pageLoader, PageAudit audit, JsonMapper json,
            Duration timeout, int maxBrowsers, BotCheckPage botChecks) {
        this(jobs, guard, pageLoader, audit, json, timeout, maxBrowsers, false, null);
        this.botChecks = botChecks;
    }

    /** For tests: the start-up checks, with no check's pages to find. */
    public AuditWorker(AuditJobs jobs, UrlGuard guard, PageLoader pageLoader, PageAudit audit, JsonMapper json,
            Duration timeout, int maxBrowsers, boolean requireProxy) {
        this(jobs, guard, pageLoader, audit, json, timeout, maxBrowsers, requireProxy, null);
    }

    /**
     * @param requireProxy {@code probe.worker.require-proxy}, true in production (profile prod):
     *     refuse to start unless the browser goes through the egress proxy. The proxy is what
     *     stops DNS rebinding and the connections request checks cannot see (HANDOFF §9).
     */
    @Autowired
    public AuditWorker(AuditJobs jobs, UrlGuard guard, PageLoader pageLoader, PageAudit audit, JsonMapper json,
            @Value("${probe.timeout}") Duration timeout, @Value("${probe.worker.max-browsers}") int maxBrowsers,
            @Value("${probe.worker.require-proxy:false}") boolean requireProxy, CheckPages checkPages) {
        if (requireProxy && !pageLoader.proxied()) {
            throw new IllegalStateException("probe.worker.require-proxy is on but probe.browser.proxy is not set:"
                    + " the worker will not scan without its egress proxy");
        }
        // A lease shorter than the timeout would let a second worker take over an audit that
        // is still running normally.
        if (jobs.lease().compareTo(timeout.plusSeconds(30)) < 0) {
            throw new IllegalStateException("probe.worker.lease (" + jobs.lease()
                    + ") must be at least 30s longer than probe.timeout (" + timeout + ")");
        }
        if (maxBrowsers < 1) {
            throw new IllegalStateException("probe.worker.max-browsers must be at least 1");
        }
        this.jobs = jobs;
        this.guard = guard;
        this.pageLoader = pageLoader;
        this.audit = audit;
        this.json = json;
        this.timeout = timeout;
        this.browsers = new Semaphore(maxBrowsers);
        this.maxBrowsers = maxBrowsers;
        this.checkPages = checkPages;
    }

    /** How many audits this process may run at once; {@link WorkerRunner} drains with that many threads. */
    public int maxBrowsers() {
        return maxBrowsers;
    }

    /** Runs audits until none is waiting (or none may be claimed). Returns how many it ran. */
    public int drain() {
        int count = 0;
        while (runNext()) {
            count++;
        }
        return count;
    }

    /**
     * Claims and runs one audit. False if nothing was claimed: the queue is empty, the global
     * cap is reached, or this process already runs its maximum number of browsers.
     */
    public boolean runNext() {
        // tryAcquire takes a permit if one is free and never waits: a thread with no permit
        // claims nothing, so the audit stays queued for a worker that has room.
        if (!browsers.tryAcquire()) {
            return false;
        }
        try {
            Optional<AuditJobs.Claim> claim = jobs.claim();
            claim.ifPresent(this::run);
            return claim.isPresent();
        } finally {
            browsers.release();
        }
    }

    private void run(AuditJobs.Claim claim) {
        // The site only (LoggedUrl): a URL's path and query can carry a token or personal data.
        log.info("Audit {} attempt {}: {}", claim.id(), claim.attempt(), LoggedUrl.of(claim.url()));
        URI url;
        try {
            // Checked again: the API checked it, but what a name resolves to can change since.
            url = guard.check(claim.url());
        } catch (UrlGuard.Rejected e) {
            FailureCode code = e.reason() == UrlGuard.Reason.BLOCKED_ADDRESS ? FailureCode.BLOCKED_ADDRESS : FailureCode.LOAD_FAILED;
            finished(claim, jobs.fail(claim, code, e.getMessage()));
            return;
        }
        // An array of one so the lambda below can change it: a lambda may only use local
        // variables that are never reassigned, but the array's contents can change.
        PageLoader.Stage[] reached = {null};
        // The site's other pages, read from a check's first page while it is open: null until
        // read, and when there was no time left to read them or the read failed.
        SitePagesProbe.Found[] found = {null};
        // The page's own report, once made: a check's first page keeps it if the deadline then
        // runs out while the site's other pages are being read.
        AuditReport[] made = {null};
        long started = System.nanoTime();
        Path folder = null;
        try {
            folder = Files.createTempDirectory("probe-audit-");
            Path screenshot = folder.resolve(SCREENSHOT_NAME);
            AuditReport report = pageLoader.withPage(url, timeout, gate(guard),
                    stage -> {
                        reached[0] = stage;
                        jobs.stage(claim, stageName(stage));
                    },
                    page -> {
                        Optional<String> check = botChecks.waitOut(page);
                        if (check.isPresent()) {
                            throw new BotCheckPage.Shown(check.get());
                        }
                        made[0] = audit.run(page, url, screenshot);
                        if (claim.firstOfCheck() && timeLeft(started).compareTo(TIME_TO_FIND_PAGES) >= 0) {
                            found[0] = checkPages.read(page);
                        }
                        return made[0];
                    });
            store(claim, url, report, screenshot, found[0]);
        } catch (PageLoader.BlockedException e) {
            // The page, or an address it redirected to, is one the guard refuses.
            FailureCode code = e.refusal().blockedAddress() ? FailureCode.BLOCKED_ADDRESS : FailureCode.LOAD_FAILED;
            finished(claim, jobs.fail(claim, code, e.getMessage()));
        } catch (BotCheckPage.Shown e) {
            // A report on the check would describe the service's page as the site's.
            finished(claim, jobs.fail(claim, FailureCode.SITE_BLOCKED, url.getHost() + " showed " + e.service()
                    + "'s bot check instead of its page, so there was nothing of the site's to scan."));
        } catch (PageLoader.TimeoutException e) {
            if (made[0] != null) {
                // The deadline ran out while a check's first page was reading the site's other
                // pages (a sitemap's redirects are fetched hop by hop, each with its own wait):
                // the page's report is whole, so it is kept, and the site counts as unread.
                log.warn("Audit {}: out of time reading the site's other pages; the page's report is kept", claim.id());
                try {
                    store(claim, url, made[0], folder.resolve(SCREENSHOT_NAME), null);
                } catch (IOException | RuntimeException notStored) {
                    // As the catch-all below: logged, and the audit tried again.
                    log.error("Audit {} failed", claim.id(), notStored);
                    finished(claim, jobs.retryOrFail(claim));
                }
                return;
            }
            finished(claim, jobs.fail(claim, FailureCode.TIMEOUT, "The page didn't finish loading and measuring within "
                    + timeout.toSeconds() + " seconds, so the scan was stopped."));
        } catch (PlaywrightException e) {
            if (reached[0] == PageLoader.Stage.LOADING_PAGE) {
                Optional<String> nowBlocked = blockedNow(claim.url());
                if (nowBlocked.isPresent()) {
                    finished(claim, jobs.fail(claim, FailureCode.BLOCKED_ADDRESS,
                            "The page couldn't be loaded, and " + nowBlocked.get()));
                } else {
                    finished(claim, jobs.fail(claim, FailureCode.LOAD_FAILED,
                            "Couldn't load the page: " + PageLoader.cause(e.getMessage())));
                }
            } else {
                // The browser would not start, or broke while measuring: worth another try.
                log.error("Audit {} failed while {}", claim.id(), reached[0], e);
                finished(claim, jobs.retryOrFail(claim));
            }
        } catch (IOException | RuntimeException e) {
            // Anything else (a bug, a full disk): logged, and the audit retried, then failed for
            // good after its last attempt, so one bad audit never stops the worker.
            log.error("Audit {} failed", claim.id(), e);
            finished(claim, jobs.retryOrFail(claim));
        } finally {
            deleteQuietly(folder);
        }
    }

    /**
     * Why the address is now one a scan must never reach, after the page failed to load. This is
     * how DNS rebinding usually looks from here: the name was public when it was checked, and
     * the egress proxy, which looks the name up again as it connects, refused it. The proxy's
     * refusal reaches the browser only as a failed fetch for https, and for http when its answer
     * arrives in pieces (Playwright's proxy client replays only what it had read by the end of
     * the headers), so the address is checked again here rather than read from the refusal.
     */
    private Optional<String> blockedNow(String submitted) {
        try {
            guard.check(submitted);
            return Optional.empty();
        } catch (UrlGuard.Rejected e) {
            // Any other refusal (the name no longer exists, say) is not a private address, so the
            // caller fails the audit as load-failed.
            return e.reason() == UrlGuard.Reason.BLOCKED_ADDRESS ? Optional.of(e.getMessage()) : Optional.empty();
        }
    }

    /**
     * The browser's request checks, answered by the URL guard: the same rules for every request
     * the page makes as for the URL that was submitted. There is no other gate in the
     * application, and no setting that loosens this one; tests loosen it only by replacing the
     * {@link UrlGuard} bean with a test class (ScannerTestSupport), which is not in the jar.
     */
    public static RequestGate gate(UrlGuard guard) {
        return new RequestGate() {
            @Override
            public Optional<Refusal> refuse(String url) {
                try {
                    guard.checkRequest(url);
                    return Optional.empty();
                } catch (UrlGuard.Rejected e) {
                    return Optional.of(refusal(e));
                }
            }

            @Override
            public Optional<Refusal> refuseConnection(String ipAddress, int port) {
                try {
                    guard.checkConnection(ipAddress, port);
                    return Optional.empty();
                } catch (UrlGuard.Rejected e) {
                    return Optional.of(refusal(e));
                }
            }
        };
    }

    private static RequestGate.Refusal refusal(UrlGuard.Rejected e) {
        return new RequestGate.Refusal(e.reason() == UrlGuard.Reason.BLOCKED_ADDRESS, e.getMessage());
    }

    /**
     * Stores the page's report and screenshots; for a check's first page, with the other pages
     * picked from {@code found} (null: the site was never read).
     */
    private void store(AuditJobs.Claim claim, URI url, AuditReport report, Path screenshot, SitePagesProbe.Found found)
            throws IOException {
        byte[] jpeg = Files.exists(screenshot) ? Files.readAllBytes(screenshot) : null;
        Path reflow = PageAudit.reflowScreenshot(screenshot);
        byte[] reflowJpeg = Files.exists(reflow) ? Files.readAllBytes(reflow) : null;
        String reportJson = json.writeValueAsString(report);
        BooleanSupplier store = () -> jobs.finish(claim, reportJson, jpeg, reflowJpeg);
        finished(claim, claim.firstOfCheck() ? checkPages.finish(claim, url, found, store) : store.getAsBoolean());
    }

    /** How much of {@code probe.timeout} is left of a scan that started at {@code started} (System.nanoTime). */
    private Duration timeLeft(long started) {
        return timeout.minus(Duration.ofNanos(System.nanoTime() - started));
    }

    /** The API's name for a stage. */
    static String stageName(PageLoader.Stage stage) {
        return switch (stage) {
            case STARTING_BROWSER -> "starting-browser";
            case LOADING_PAGE -> "loading-page";
            case MEASURING -> "measuring";
        };
    }

    private static void finished(AuditJobs.Claim claim, boolean stored) {
        if (!stored) {
            // The lease ran out and another worker took the audit over; its result stands.
            log.warn("Audit {}: lease lost, result not stored", claim.id());
        }
    }

    private static void deleteQuietly(Path folder) {
        if (folder == null) {
            return;
        }
        try (Stream<Path> paths = Files.walk(folder)) {
            // Deepest first, so each folder is empty when its turn comes.
            paths.sorted(Comparator.reverseOrder()).forEach(path -> {
                try {
                    Files.deleteIfExists(path);
                } catch (IOException e) {
                    throw new UncheckedIOException(e);
                }
            });
        } catch (IOException | UncheckedIOException e) {
            // Logged, not thrown: the result is already stored, and a leftover temp folder costs
            // only disk, not the audit.
            log.warn("Could not delete {}", folder, e);
        }
    }
}
