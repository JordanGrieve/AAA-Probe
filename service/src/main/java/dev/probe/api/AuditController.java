package dev.probe.api;

import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.WorkerLauncher;
import jakarta.servlet.http.HttpServletRequest;
import java.net.URI;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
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
    private final WorkerLauncher launcher;
    private final RateLimiter rateLimiter;
    private final JsonMapper json;

    AuditController(UrlGuard guard, AuditJobs jobs, WorkerLauncher launcher, RateLimiter rateLimiter, JsonMapper json) {
        this.guard = guard;
        this.jobs = jobs;
        this.launcher = launcher;
        this.rateLimiter = rateLimiter;
        this.json = json;
    }

    /** The POST body. A record is a small immutable class; Jackson fills it from {"url": "..."}. */
    record SubmitRequest(String url) {}

    /**
     * Queues an audit (202), or answers with the audit of the same URL from the last ten
     * minutes (200), so a refresh or a second click never starts another browser.
     * {@code required = false} lets a missing body reach the check below and get the
     * contract's invalid-url answer instead of Spring's own error.
     */
    @PostMapping(path = "/v1/audits", consumes = MediaType.APPLICATION_JSON_VALUE)
    ResponseEntity<AuditJobs.Submitted> submit(@RequestBody(required = false) SubmitRequest body, HttpServletRequest request) {
        Optional<Duration> retryAfter = rateLimiter.retryAfter(request.getRemoteAddr());
        if (retryAfter.isPresent()) {
            throw new ApiErrors.RateLimited(retryAfter.get());
        }
        URI url = guard.check(body == null ? null : body.url());
        Optional<AuditJobs.Submitted> cached = jobs.recent(url.toString());
        if (cached.isPresent()) {
            return ResponseEntity.ok(cached.get());
        }
        UUID id = jobs.insert(url.toString());
        launcher.launch();
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(new AuditJobs.Submitted(id, "queued"));
    }

    /** The GET body. Every field is always present; the ones that do not apply yet are null. */
    record AuditView(UUID id, String url, String status, String stage, Instant createdAt, Instant finishedAt,
            Failure failure, JsonNode report, String screenshot) {}

    record Failure(String code, String message) {}

    @GetMapping("/v1/audits/{id}")
    AuditView get(@PathVariable String id) {
        AuditJobs.Audit audit = jobs.find(parseId(id)).orElseThrow(ApiErrors.NotFound::new);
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
                audit.hasScreenshot() ? "/v1/audits/" + audit.id() + "/screenshot" : null);
    }

    @GetMapping("/v1/audits/{id}/screenshot")
    ResponseEntity<byte[]> screenshot(@PathVariable String id) {
        byte[] jpeg = jobs.screenshot(parseId(id)).orElseThrow(ApiErrors.NotFound::new);
        return ResponseEntity.ok()
                .contentType(MediaType.IMAGE_JPEG)
                // A finished audit's screenshot never changes.
                .header(HttpHeaders.CACHE_CONTROL, "private, max-age=86400, immutable")
                .body(jpeg);
    }

    /** Anything that is not a UUID cannot be an audit, so it is not found rather than a 400. */
    private static UUID parseId(String id) {
        try {
            return UUID.fromString(id);
        } catch (IllegalArgumentException e) {
            throw new ApiErrors.NotFound();
        }
    }
}
