package dev.probe.api;

import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.Checks;
import dev.probe.jobs.WorkerLauncher;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The scanner's HTTP API, exactly as FRONTEND-PLAN.md §5 "The API contract" describes it.
 *
 * <p>{@code @RestController} makes Spring route HTTP requests to the methods below by their
 * {@code @GetMapping} / {@code @PostMapping} paths, and turn what they return into JSON with
 * Jackson. {@code ResponseEntity} is a body plus a status code and headers.
 *
 * <p>This package never imports Playwright or the engine: "The app never imports Playwright.
 * The only coupling is the HTTP contract" (HANDOFF §5). It only reads and writes the queue.
 */
@RestController
@Profile("api")
class AuditController {

    private final UrlGuard guard;
    private final AuditJobs jobs;
    private final Checks checks;
    private final WorkerLauncher launcher;
    private final RateLimiter rateLimiter;
    private final BotCheck botCheck;
    private final ClientAddress clientAddress;
    private final JsonMapper json;
    private final int maxQueued;
    private final String screenshotCaching;

    /**
     * @param retention how long an audit is kept (probe.retention): a browser may keep its
     *     screenshots that long, since they never change
     */
    AuditController(UrlGuard guard, AuditJobs jobs, Checks checks, WorkerLauncher launcher, RateLimiter rateLimiter,
            BotCheck botCheck, ClientAddress clientAddress, JsonMapper json,
            @Value("${probe.api.max-queued}") int maxQueued, @Value("${probe.retention}") Duration retention) {
        this.guard = guard;
        this.jobs = jobs;
        this.checks = checks;
        this.launcher = launcher;
        this.rateLimiter = rateLimiter;
        this.botCheck = botCheck;
        this.clientAddress = clientAddress;
        this.json = json;
        this.maxQueued = maxQueued;
        this.screenshotCaching = "private, max-age=" + retention.toSeconds() + ", immutable";
    }

    /**
     * The POST body. A record is a small immutable class; Jackson fills it from
     * {"url": "...", "turnstileToken": "...", "pages": 5}. The token is the bot check's
     * (BotCheck), and only needed while that is on. {@code pages} is how many pages of the site to
     * scan, the address given first: 1 (or left out) for that page alone, up to {@link #MAX_PAGES}.
     */
    record SubmitRequest(String url, String turnstileToken, JsonNode pages) {}

    /** The most pages one submission may ask for (HANDOFF §2, "Crawling": fixed caps). */
    static final int MAX_PAGES = 5;

    /**
     * Queues an audit (202), or answers with the audit of the same URL from the last hour
     * (200), so a refresh, a second click or the same page asked for again never starts
     * another browser. {@code required = false} lets a missing body reach the check below and
     * get the contract's invalid-url answer instead of Spring's own error.
     *
     * <p>The steps are ordered by cost, cheapest first, and each is paid for before the next:
     * <ol>
     *   <li>the URL's shape (no DNS, no database): a malformed URL is refused for free;</li>
     *   <li>the cache (one indexed read): a cached audit is answered without counting it
     *       against any limit or asking for the bot check, since it starts nothing;</li>
     *   <li>the client's limits, per hour and per day, then its network's: from here on every submission counts,
     *       refused or not, because the next steps call Cloudflare and make a DNS lookup on the
     *       client's behalf;</li>
     *   <li>the bot check (a call to Cloudflare), when it is on;</li>
     *   <li>the queue length: when the queue is full everyone is told to come back later; and
     *       the month's worker time (one read): once it is used up, no scan starts this month;</li>
     *   <li>the full check, with DNS;</li>
     *   <li>the site's daily limit, then everyone's for the day and the month: counted only for an
     *       address that will really be scanned, so refused addresses never use up a site's, the
     *       day's or the month's scans;</li>
     *   <li>the insert.</li>
     * </ol>
     */
    @PostMapping(path = "/v1/audits", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<AuditJobs.Submitted> submit(@RequestBody(required = false) SubmitRequest body, HttpServletRequest request) {
        String raw = body == null ? null : body.url();
        int pages = pagesAskedFor(body);
        URI normal = guard.normalForm(raw);
        Optional<AuditJobs.Submitted> cached = pages == 1 ? jobs.recent(normal.toString())
                : checks.recent(normal.toString(), pages);
        if (cached.isPresent()) {
            return ResponseEntity.ok(cached.get());
        }
        refuseIf(rateLimiter.forClient(clientAddress.of(request)), "Too many scans from your address.");
        refuseIf(rateLimiter.forNetwork(clientAddress.networkOf(request)), "Too many scans from your network.");
        botCheck.check(body == null ? null : body.turnstileToken(), clientAddress.visitor(request));
        if (jobs.queued() >= maxQueued) {
            throw new ApiErrors.RateLimited(new RateLimiter.Refusal(RateLimiter.Limit.BUSY, BUSY_RETRY),
                    "WCAG Checker is busy with other scans.");
        }
        refuseIf(rateLimiter.workerTimeLeft(), MONTH_USED_UP);
        URI url = guard.check(raw);
        refuseIf(rateLimiter.forSite(url), "WCAG Checker has scanned this site as many times as it allows in a day.");
        refuseIf(rateLimiter.forEveryone(), "WCAG Checker has run as many scans as it can today.");
        refuseIf(rateLimiter.forTheMonth(), MONTH_USED_UP);
        // A check's other pages are counted against the site's and everyone's limits when its
        // first page's worker queues them (jobs.Checks), as each is known only then.
        AuditJobs.Submitted queued = pages == 1 ? new AuditJobs.Submitted(jobs.insert(url.toString()), "queued", null)
                : checks.insert(url.toString(), pages);
        launcher.launch();
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(queued);
    }

    /**
     * How many pages the body asks for: 1 when it doesn't say. Read from the JSON as it was sent,
     * since Jackson would turn 2.5 or "2" into 2 for an int: anything but a whole number from 1 to
     * {@link #MAX_PAGES} is refused.
     */
    private static int pagesAskedFor(SubmitRequest body) {
        JsonNode pages = body == null ? null : body.pages();
        if (pages == null || pages.isNull()) {
            return 1;
        }
        if (!pages.isIntegralNumber() || !pages.canConvertToInt() || pages.intValue() < 1 || pages.intValue() > MAX_PAGES) {
            throw new ApiErrors.InvalidPages(MAX_PAGES);
        }
        return pages.intValue();
    }

    static final String MONTH_USED_UP = "WCAG Checker has run as many scans as it can this month.";

    private static void refuseIf(Optional<RateLimiter.Refusal> refusal, String why) {
        if (refusal.isPresent()) {
            throw new ApiErrors.RateLimited(refusal.get(), why);
        }
    }

    /**
     * How long a client is asked to wait when the queue is full. The contract's 429 is reused
     * (not a new 503 code) so the viewer needs no change: it already shows the message and waits
     * for Retry-After.
     */
    static final Duration BUSY_RETRY = Duration.ofSeconds(60);

    /**
     * The GET body. Every field is always present; the ones that do not apply yet are null.
     * {@code reflowScreenshot} is the reflow check's image, 320 pixels wide: null for an audit
     * from before the check.
     */
    record AuditView(UUID id, String url, String status, String stage, Instant createdAt, Instant finishedAt,
            Failure failure, JsonNode report, String screenshot, String reflowScreenshot) {}

    record Failure(String code, String message) {}

    /**
     * An audit still queued this long after it was submitted may have no worker coming (starting
     * one failed, or the worker was lost), so a poll asks the launcher again. The launcher starts
     * one only if none is already starting (WorkerLaunches), so polls never start a storm.
     */
    static final Duration STILL_QUEUED = Duration.ofSeconds(30);

    @GetMapping("/v1/audits/{id}")
    AuditView get(@PathVariable String id) {
        AuditJobs.Audit audit = jobs.find(parseId(id)).orElseThrow(ApiErrors.NotFound::new);
        if (audit.status().equals("queued") && audit.createdAt().isBefore(Instant.now().minus(STILL_QUEUED))) {
            launcher.launch();
        }
        return new AuditView(
                audit.id(),
                audit.url(),
                audit.status(),
                audit.stage(),
                audit.createdAt(),
                audit.finishedAt(),
                audit.failureCode() == null ? null : new Failure(audit.failureCode(), audit.failureMessage()),
                // The stored report goes out as JSON, not as a string of JSON.
                audit.report() == null ? null : json.readTree(audit.report()),
                audit.hasScreenshot() ? "/v1/audits/" + audit.id() + "/screenshot" : null,
                audit.hasReflowScreenshot() ? "/v1/audits/" + audit.id() + "/screenshot-320" : null);
    }

    /**
     * The GET body of a check: its pages in order, the address given first, each with its own
     * status (its report is at its own {@code /v1/audits/{id}}). {@code status} is "done" once
     * every page queued has finished and none is still to be found: the first page has finished,
     * and, unless it failed, its worker has looked for the others ({@code foundIn} is set).
     * {@code stoppedBy} is the limit that kept pages out, or null.
     */
    record CheckView(UUID id, String url, int pages, String status, String foundIn, String stoppedBy,
            Instant createdAt, List<CheckPage> audits) {}

    record CheckPage(UUID id, String url, String status, String stage, Failure failure) {}

    @GetMapping("/v1/checks/{id}")
    CheckView check(@PathVariable String id) {
        Checks.Check check = checks.find(parseId(id, "check"))
                // A check with no pages is one retention is deleting: its pages went first.
                .filter(found -> !found.audits().isEmpty())
                .orElseThrow(() -> new ApiErrors.NotFound("check"));
        // A worker scanning one of its pages drains the rest after it: starting more would only
        // count towards the tripwire on worker runs, which closes the API (deploy/README.md).
        Instant stillQueued = Instant.now().minus(STILL_QUEUED);
        boolean beingScanned = check.audits().stream().anyMatch(Checks.Page::beingScanned);
        if (!beingScanned && check.audits().stream().anyMatch(page -> page.status().equals("queued") && page.createdAt().isBefore(stillQueued))) {
            launcher.launch();
        }
        boolean pagesFinished = check.audits().stream().allMatch(page -> FINISHED.contains(page.status()));
        boolean done = pagesFinished && (check.foundIn() != null || noMoreComing(check.audits().getFirst()));
        return new CheckView(check.id(), check.url(), check.pages(), done ? "done" : "running", check.foundIn(),
                check.stoppedBy(), check.createdAt(), check.audits().stream()
                        .map(page -> new CheckPage(page.id(), page.url(), page.status(), page.stage(),
                                page.failureCode() == null ? null : new Failure(page.failureCode(), page.failureMessage())))
                        .toList());
    }

    private static final Set<String> FINISHED = Set.of("done", "failed");

    /**
     * Whether a check whose other pages were never looked for will get none: its first page
     * failed, or finished long enough ago that no worker can still be adding them. The second is
     * for a first page finished by a worker that knows nothing of checks (one still draining on
     * the previous image during a release, or after a rollback), which would otherwise leave the
     * check running for ever.
     */
    private static boolean noMoreComing(Checks.Page first) {
        return first.status().equals("failed") || (first.status().equals("done") && first.finishedAt() != null
                && first.finishedAt().isBefore(Instant.now().minus(NEVER_LOOKED)));
    }

    /** Longer than the transaction that stores a first page and queues the others ever takes. */
    static final Duration NEVER_LOOKED = Duration.ofMinutes(2);

    @GetMapping("/v1/audits/{id}/screenshot-320")
    ResponseEntity<byte[]> reflowScreenshot(@PathVariable String id) {
        UUID audit = parseId(id);
        spendOnScreenshot(jobs.reflowScreenshotSize(audit));
        return jpeg(jobs.reflowScreenshot(audit));
    }

    @GetMapping("/v1/audits/{id}/screenshot")
    ResponseEntity<byte[]> screenshot(@PathVariable String id) {
        UUID audit = parseId(id);
        spendOnScreenshot(jobs.screenshotSize(audit));
        return jpeg(jobs.screenshot(audit));
    }

    /**
     * Counts a screenshot against the hour's budget for screenshots sent (RateLimiter.forScreenshot)
     * before it is read, so a refused one costs neither the database's traffic nor ours. Its size
     * comes first: no such screenshot is not found, whatever the budget.
     */
    private void spendOnScreenshot(Optional<Long> size) {
        refuseIf(rateLimiter.forScreenshot(size.orElseThrow(ApiErrors.NotFound::new)),
                "WCAG Checker has sent as many screenshots as it can this hour.");
    }

    /** A finished audit's screenshot never changes, so the browser may keep it as long as the audit is kept. */
    private ResponseEntity<byte[]> jpeg(Optional<byte[]> jpeg) {
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                .header(HttpHeaders.CACHE_CONTROL, screenshotCaching)
                .body(jpeg.orElseThrow(ApiErrors.NotFound::new));
    }

    /** Anything that is not a UUID cannot be an audit, so it is not found rather than a 400. */
    private static UUID parseId(String id) {
        return parseId(id, "audit");
    }

    /** @param what what the id is of, for the not-found message: "audit" or "check" */
    private static UUID parseId(String id, String what) {
        try {
            return UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            throw new ApiErrors.NotFound(what);
        }
    }
}
