package dev.probe.worker;

import com.microsoft.playwright.PlaywrightException;
import dev.probe.audit.AuditReport;
import dev.probe.audit.PageAudit;
import dev.probe.browser.PageLoader;
import dev.probe.browser.RequestGate;
import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.FailureCode;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.net.URI;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.Comparator;
import java.util.Optional;
import java.util.stream.Stream;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

    public AuditWorker(AuditJobs jobs, UrlGuard guard, PageLoader pageLoader, PageAudit audit, JsonMapper json,
            @Value("${probe.timeout}") Duration timeout) {
        // A lease shorter than the timeout would let a second worker take over an audit that
        // is still running normally.
        if (jobs.lease().compareTo(timeout.plusSeconds(30)) < 0) {
            throw new IllegalStateException("probe.worker.lease (" + jobs.lease()
                    + ") must be at least 30s longer than probe.timeout (" + timeout + ")");
        }
        this.jobs = jobs;
        this.guard = guard;
        this.pageLoader = pageLoader;
        this.audit = audit;
        this.json = json;
        this.timeout = timeout;
    }

    /** Runs audits until none is waiting. Returns how many it ran. */
    public int drain() {
        int count = 0;
        while (runNext()) {
            count++;
        }
        return count;
    }

    /** Claims and runs one audit. False if the queue was empty. */
    public boolean runNext() {
        Optional<AuditJobs.Claim> claim = jobs.claim();
        claim.ifPresent(this::run);
        return claim.isPresent();
    }

    private void run(AuditJobs.Claim claim) {
        log.info("Audit {} attempt {}: {}", claim.id(), claim.attempt(), claim.url());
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
        Path folder = null;
        try {
            folder = Files.createTempDirectory("probe-audit-");
            Path screenshot = folder.resolve(SCREENSHOT_NAME);
            AuditReport report = pageLoader.withPage(url, timeout, gate(guard),
                    stage -> {
                        reached[0] = stage;
                        jobs.stage(claim, stageName(stage));
                    },
                    page -> audit.run(page, url, screenshot));
            byte[] jpeg = Files.exists(screenshot) ? Files.readAllBytes(screenshot) : null;
            finished(claim, jobs.finish(claim, json.writeValueAsString(report), jpeg));
        } catch (PageLoader.BlockedException e) {
            // The page, or an address it redirected to, is one the guard refuses.
            FailureCode code = e.refusal().blockedAddress() ? FailureCode.BLOCKED_ADDRESS : FailureCode.LOAD_FAILED;
            finished(claim, jobs.fail(claim, code, e.getMessage()));
        } catch (PageLoader.TimeoutException e) {
            finished(claim, jobs.fail(claim, FailureCode.TIMEOUT, "The page didn't finish loading and measuring within "
                    + timeout.toSeconds() + " seconds, so the scan was stopped."));
        } catch (PlaywrightException e) {
            if (reached[0] == PageLoader.Stage.LOADING_PAGE) {
                finished(claim, jobs.fail(claim, FailureCode.LOAD_FAILED,
                        "Couldn't load the page: " + PageLoader.cause(e.getMessage())));
            } else {
                // The browser would not start, or broke while measuring: worth another try.
                log.error("Audit {} failed while {}", claim.id(), reached[0], e);
                finished(claim, jobs.retryOrFail(claim));
            }
        } catch (IOException | RuntimeException e) {
            log.error("Audit {} failed", claim.id(), e);
            finished(claim, jobs.retryOrFail(claim));
        } finally {
            deleteQuietly(folder);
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
            log.warn("Could not delete {}", folder, e);
        }
    }
}
