package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.PageAudit;
import dev.probe.browser.PageLoader;
import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.FailureCode;
import dev.probe.jobs.RateLimits;
import dev.probe.worker.AuditWorker;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.transaction.support.TransactionTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * The queue and the worker against a real Postgres: claims under contention, leases running
 * out, the dead letter, the hard timeout, and the worker process that drains and exits.
 *
 * <p>Profiles api and worker without local, and no web server: nothing drains the queue unless
 * a test says so, so each test controls exactly when a worker runs.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles({"api", "worker"})
@Import(ScannerTestSupport.LetThePageServerThrough.class)
class AuditQueueTest {

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    @Autowired
    JdbcClient db;

    @Autowired
    AuditJobs jobs;

    /** Runs a lambda inside one database transaction (Spring's programmatic @Transactional). */
    @Autowired
    TransactionTemplate transaction;

    @Autowired
    UrlGuard guard;

    @Autowired
    PageLoader pageLoader;

    @Autowired
    PageAudit pageAudit;

    @Autowired
    JsonMapper json;

    @BeforeEach
    void emptyTheQueue() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM rate_limits").update();
    }

    /**
     * Each attempt's time, from its claim to its end, is added to this month's worker time, which
     * the API's monthly budget reads (probe.api.monthly-worker-time). Every way an attempt ends
     * counts: finished, failed, put back in the queue, and a worker that died: its lease runs out
     * and the audit is claimed again or dead-lettered. Times are set by moving started_at back.
     */
    @Test
    void eachAttemptsTimeIsAddedToTheMonthsWorkerTime() {
        UUID done = jobs.insert("https://done.test/");
        UUID failed = jobs.insert("https://failed.test/");
        UUID crashed = jobs.insert("https://crashed.test/");
        UUID died = jobs.insert("https://died.test/");

        assertThat(jobs.finish(claimStartedAgo(done, 90), "{}", null)).isTrue();
        assertThat(jobs.fail(claimStartedAgo(failed, 30), FailureCode.LOAD_FAILED, "Couldn't load the page.")).isTrue();
        assertThat(jobs.retryOrFail(claimStartedAgo(crashed, 20))).as("back in the queue").isTrue();
        claimStartedAgo(crashed, 40);
        expireLease(crashed);
        // This claim also dead-letters crashed: its last attempt's lease ran out.
        claimStartedAgo(died, 50);
        expireLease(died);

        // died's first attempt's lease ran out: the next claim takes it again.
        AuditJobs.Claim again = jobs.claim().orElseThrow();

        assertThat(again.id()).isEqualTo(died);
        assertThat(jobs.find(crashed).orElseThrow().status()).isEqualTo("failed");
        assertThat(workerSeconds()).as("90 + 30 + 20 + 40 + 50").isBetween(230L, 235L);
    }

    /** Claims the audit, which must be next in the queue, and says it started this many seconds ago. */
    private AuditJobs.Claim claimStartedAgo(UUID id, int seconds) {
        AuditJobs.Claim claim = jobs.claim().orElseThrow();
        assertThat(claim.id()).isEqualTo(id);
        db.sql("UPDATE audits SET started_at = now() - :seconds * interval '1 second' WHERE id = :id")
                .param("seconds", seconds).param("id", id).update();
        return claim;
    }

    private long workerSeconds() {
        return db.sql("SELECT coalesce(sum(count), 0) FROM rate_limits WHERE client = :counter")
                .param("counter", RateLimits.MONTH_WORKER_SECONDS).query(Long.class).single();
    }

    /**
     * While another transaction holds the oldest audit's row lock (a worker part-way through
     * updating it), a claim gets the next audit at once: it neither waits for the lock nor takes
     * the same row. This is what {@code FOR UPDATE SKIP LOCKED} is for.
     *
     * <p>Claims themselves take turns (the global cap needs them to; see {@link AuditJobs#claim()}),
     * so the lock here is taken by a plain {@code SELECT ... FOR UPDATE}, not by a second claim.
     */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void aClaimSkipsAnAuditAnotherTransactionHasLocked() throws Exception {
        UUID older = jobs.insert("https://one.test/");
        UUID newer = jobs.insert("https://two.test/");
        CountDownLatch locked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            Future<?> holder = threads.submit(() -> transaction.executeWithoutResult(status -> {
                db.sql("SELECT id FROM audits WHERE id = :id FOR UPDATE").param("id", older).query().listOfRows();
                locked.countDown();
                await(release);
            }));
            assertThat(locked.await(20, TimeUnit.SECONDS)).isTrue();

            Optional<AuditJobs.Claim> claim = threads.submit(() -> jobs.claim()).get(10, TimeUnit.SECONDS);
            release.countDown();
            holder.get(10, TimeUnit.SECONDS);

            assertThat(claim.map(AuditJobs.Claim::id)).hasValue(newer);
        } finally {
            release.countDown();
            threads.shutdownNow();
        }
    }

    /**
     * The global cap ({@code probe.worker.max-running}): with that many audits running, nothing
     * more is claimed until one finishes. An audit whose lease ran out (its worker died) does not
     * count as running.
     */
    @Test
    void noMoreAuditsAreClaimedThanTheGlobalCap() {
        AuditJobs capped = jobsWithCap(2);
        for (int i = 0; i < 4; i++) {
            capped.insert("https://site" + i + ".test/");
        }

        AuditJobs.Claim first = capped.claim().orElseThrow();
        AuditJobs.Claim second = capped.claim().orElseThrow();
        assertThat(capped.claim()).as("two running, the cap is two").isEmpty();

        assertThat(capped.finish(first, "{}", null)).isTrue();
        AuditJobs.Claim third = capped.claim().orElseThrow();
        assertThat(capped.claim()).isEmpty();

        expireLease(second.id());
        assertThat(capped.claim()).as("a dead worker's audit frees its place").isPresent();
        assertThat(third.id()).isNotIn(first.id(), second.id());
    }

    /**
     * Many workers claiming at the same moment still respect the global cap: the claims take
     * turns, so none of them counts the running audits before another's claim is committed.
     */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void workersRacingForClaimsStillRespectTheGlobalCap() throws Exception {
        AuditJobs capped = jobsWithCap(3);
        for (int i = 0; i < 20; i++) {
            capped.insert("https://site" + i + ".test/");
        }
        List<UUID> claimed = Collections.synchronizedList(new ArrayList<>());
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService workers = Executors.newFixedThreadPool(10);
        List<Future<?>> done = new ArrayList<>();
        for (int w = 0; w < 10; w++) {
            done.add(workers.submit(() -> {
                await(start);
                capped.claim().ifPresent(c -> claimed.add(c.id()));
            }));
        }
        start.countDown();
        for (Future<?> worker : done) {
            worker.get(30, TimeUnit.SECONDS);
        }
        workers.shutdown();

        assertThat(claimed).hasSize(3).doesNotHaveDuplicates();
    }

    /**
     * The per-process cap ({@code probe.worker.max-browsers}, here 1): while this worker's one
     * browser is busy with a page that hangs, another thread of the same worker claims nothing,
     * and the second audit stays queued.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aWorkerRunsNoMoreBrowsersThanItsCap() throws Exception {
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(10), 1);
        UUID hanging = jobs.insert(PageServer.url("/pages/hang.html"));
        CompletableFuture<Boolean> busy = CompletableFuture.supplyAsync(worker::runNext);
        while (!"running".equals(jobs.find(hanging).orElseThrow().status())) {
            Thread.sleep(50);
        }
        UUID waiting = jobs.insert(PageServer.url("/pages/titled.html"));

        boolean ranAnother = worker.runNext();

        assertThat(ranAnother).isFalse();
        assertThat(jobs.find(waiting).orElseThrow().status()).isEqualTo("queued");
        assertThat(busy.get(60, TimeUnit.SECONDS)).isTrue();
    }

    /** Many workers racing for many audits: each audit is claimed exactly once. */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void manyWorkersNeverClaimTheSameAudit() throws Exception {
        // A cap above the number of audits, so that only the queue limits the claims.
        AuditJobs uncapped = jobsWithCap(1000);
        Set<UUID> queued = new HashSet<>();
        for (int i = 0; i < 40; i++) {
            queued.add(jobs.insert("https://site" + i + ".test/"));
        }
        List<UUID> claimed = Collections.synchronizedList(new ArrayList<>());
        CountDownLatch start = new CountDownLatch(1);
        ExecutorService workers = Executors.newFixedThreadPool(8);
        List<Future<?>> done = new ArrayList<>();
        for (int w = 0; w < 8; w++) {
            done.add(workers.submit(() -> {
                await(start);
                for (Optional<AuditJobs.Claim> c = uncapped.claim(); c.isPresent(); c = uncapped.claim()) {
                    claimed.add(c.get().id());
                }
            }));
        }
        start.countDown();
        for (Future<?> worker : done) {
            worker.get(30, TimeUnit.SECONDS);
        }
        workers.shutdown();

        assertThat(claimed).hasSize(40).doesNotHaveDuplicates();
        assertThat(new HashSet<>(claimed)).isEqualTo(queued);
    }

    /**
     * A worker that dies keeps its claim only until the lease runs out; then the audit is claimed
     * again, and the dead worker can no longer write to it. After the last allowed attempt
     * (probe.worker.max-attempts, 2) it fails as internal instead: the dead letter.
     */
    @Test
    void anExpiredLeaseIsRetriedThenDeadLettered() {
        UUID id = jobs.insert("https://crashy.test/");

        AuditJobs.Claim first = jobs.claim().orElseThrow();
        assertThat(jobs.claim()).as("the lease is still held").isEmpty();
        expireLease(id);
        AuditJobs.Claim second = jobs.claim().orElseThrow();

        assertThat(second.id()).isEqualTo(id);
        assertThat(second.attempt()).isEqualTo(2);
        assertThat(second.token()).isNotEqualTo(first.token());
        assertThat(jobs.finish(first, "{}", null)).as("the first worker's late result is not stored").isFalse();
        assertThat(jobs.find(id).orElseThrow().status()).isEqualTo("running");

        expireLease(id);

        assertThat(jobs.claim()).as("no third attempt").isEmpty();
        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("internal");
        assertThat(audit.attemptCount()).isEqualTo(2);
        assertThat(audit.finishedAt()).isNotNull();
    }

    /**
     * hang.html blocks its main thread after load. The worker's deadline kills that browser and
     * the audit fails with code timeout, while the stage it reached is visible during the wait.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aPageThatHangsFailsWithTimeout() throws Exception {
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(5), 1);
        UUID id = jobs.insert(PageServer.url("/pages/hang.html"));

        CompletableFuture<Integer> drained = CompletableFuture.supplyAsync(worker::drain);
        String stage = null;
        while (!drained.isDone() && !"measuring".equals(stage)) {
            Thread.sleep(100);
            stage = jobs.find(id).orElseThrow().stage();
        }
        assertThat(drained.get(60, TimeUnit.SECONDS)).isEqualTo(1);

        assertThat(stage).as("seen while it hung").isEqualTo("measuring");
        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("timeout");
        assertThat(audit.failureMessage()).isEqualTo(
                "The page didn't finish loading and measuring within 5 seconds, so the scan was stopped.");
        assertThat(audit.stage()).isNull();
        assertThat(audit.report()).isNull();
    }

    /**
     * {@code --spring.profiles.active=worker} on its own: drains what is queued, then the
     * application ends (HANDOFF §5: exit rather than poll). The worker checks the address again
     * before loading anything, so an audit that now points somewhere private fails as
     * blocked-address without a browser starting.
     */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void theWorkerProfileDrainsTheQueueAndExits() {
        UUID id = jobs.insert("http://10.0.0.1/");

        int code = SpringApplication.exit(SpringApplication.run(ProbeApplication.class,
                "--spring.profiles.active=worker",
                "--spring.datasource.url=" + ScannerTestSupport.jdbcUrl(),
                "--spring.datasource.username=" + ScannerTestSupport.username(),
                "--spring.datasource.password=" + ScannerTestSupport.password()));

        assertThat(code).isZero();
        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("blocked-address");
        assertThat(audit.failureMessage()).isEqualTo("10.0.0.1 points to a private address, which WCAG Checker doesn't scan.");
    }

    /**
     * The submitted URL passed the check, but the page redirects to a private address. The
     * worker's browser refuses the redirect and the audit fails as blocked-address, with no
     * report and no screenshot.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aPageThatRedirectsToAPrivateAddressFailsAsBlockedAddress() {
        UUID id = jobs.insert(PageServer.url("/redirect?to=http%3A%2F%2F10.0.0.1%2Fadmin"));
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(60), 1);

        assertThat(worker.drain()).isEqualTo(1);

        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("blocked-address");
        assertThat(audit.failureMessage()).isEqualTo("10.0.0.1 points to a private address, which WCAG Checker doesn't scan.");
        assertThat(audit.report()).isNull();
        assertThat(audit.hasScreenshot()).isFalse();
    }

    /**
     * A scanned URL's path and query can carry a token, a session id or an email address (a
     * password-reset link, say), and logs are kept longer and read more widely than the audit.
     * So the worker's log lines name the audit and the site only: not the submitted URL's path
     * or query, nor those of the requests its page made that were refused. The page here asks
     * for an image at a private address whose URL carries a secret, and its own URL carries
     * another.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    @ExtendWith(OutputCaptureExtension.class)
    void logLinesNameTheSiteButNeverAUrlsPathOrQuery(CapturedOutput output) {
        String trap = "http://10.0.0.1/leak?token=probe-request-secret";
        UUID id = jobs.insert(PageServer.url("/pages/escape.html?kind=image&trap="
                + URLEncoder.encode(trap, StandardCharsets.UTF_8) + "&session=probe-page-secret"));
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(60), 1);

        assertThat(worker.drain()).isEqualTo(1);

        assertThat(jobs.find(id).orElseThrow().status()).isEqualTo("done");
        assertThat(output.getAll())
                .contains("Audit " + id + " attempt 1: " + PageServer.origin())
                .contains("Refused 1 request(s) while loading " + PageServer.origin() + ", to [http://10.0.0.1]")
                .doesNotContain("probe-page-secret")
                .doesNotContain("probe-request-secret")
                .doesNotContain("/pages/escape.html")
                .doesNotContain("/leak");
    }

    /**
     * DNS rebinding as the worker sees it when the egress proxy stops the connection: the name
     * was public when it was checked, the page then failed to load (the proxy's refusal reaches
     * the browser only as a failed fetch, always for https and sometimes for http), and the name
     * now points to a private address. The audit fails as blocked-address, not load-failed.
     * Here the name never loads at all (.invalid has no DNS), which is what the browser sees.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aPageThatFailsToLoadWhileItsNameTurnsPrivateFailsAsBlockedAddress() throws Exception {
        java.util.concurrent.atomic.AtomicInteger lookups = new java.util.concurrent.atomic.AtomicInteger();
        // The worker's check and the browser's request check are told a public address; every
        // later lookup gets a private one.
        UrlGuard rebinding = new UrlGuard(host -> new java.net.InetAddress[] {java.net.InetAddress.getByAddress(host,
                lookups.incrementAndGet() <= 2 ? new byte[] {93, (byte) 184, (byte) 215, 14} : new byte[] {10, 0, 0, 1})});
        UUID id = jobs.insert("http://rebind.invalid/");
        AuditWorker worker = new AuditWorker(jobs, rebinding, pageLoader, pageAudit, json, Duration.ofSeconds(60), 1);

        assertThat(worker.drain()).isEqualTo(1);

        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.failureCode()).isEqualTo("blocked-address");
        assertThat(audit.failureMessage()).isEqualTo("The page couldn't be loaded, and rebind.invalid points to"
                + " a private address, which WCAG Checker doesn't scan.");
        assertThat(audit.report()).isNull();
    }

    /** A page that fails to load while its name stays public is still load-failed. */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aPageThatFailsToLoadWhileItsNameStaysPublicFailsAsLoadFailed() {
        UrlGuard stillPublic = new UrlGuard(host -> new java.net.InetAddress[] {
                java.net.InetAddress.getByAddress(host, new byte[] {93, (byte) 184, (byte) 215, 14})});
        UUID id = jobs.insert("http://gone.invalid/");
        AuditWorker worker = new AuditWorker(jobs, stillPublic, pageLoader, pageAudit, json, Duration.ofSeconds(60), 1);

        assertThat(worker.drain()).isEqualTo(1);

        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.failureCode()).isEqualTo("load-failed");
        assertThat(audit.failureMessage()).startsWith("Couldn't load the page: ");
    }

    /**
     * The site answered with its bot check (Cloudflare's "Just a moment...") rather than its
     * page. A report on the check would describe Cloudflare's page as the site's, so the audit
     * fails as site-blocked instead, saying whose check it was, with no report and no screenshot.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aSitesBotCheckFailsAsSiteBlockedRatherThanBeingReported() {
        UUID id = jobs.insert(PageServer.url("/pages/bot-check-cloudflare.html"));
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(60), 1,
                new dev.probe.browser.BotCheckPage(Duration.ofSeconds(1)));

        assertThat(worker.drain()).isEqualTo(1);

        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("site-blocked");
        assertThat(audit.failureMessage()).isEqualTo("127.0.0.1 showed Cloudflare's bot check instead of its page,"
                + " so there was nothing of the site's to scan.");
        assertThat(audit.report()).isNull();
        assertThat(audit.hasScreenshot()).isFalse();
    }

    /** The same queue as the application's, with a different global cap. */
    private AuditJobs jobsWithCap(int maxRunning) {
        return new AuditJobs(db, transaction, jobs.lease(), 2, maxRunning, Duration.ofMinutes(10));
    }

    /** What a crashed worker leaves behind once its lease has run out. */
    private void expireLease(UUID id) {
        db.sql("UPDATE audits SET lease_until = now() - interval '1 second' WHERE id = :id").param("id", id).update();
    }

    private static void await(CountDownLatch latch) {
        try {
            assertThat(latch.await(30, TimeUnit.SECONDS)).isTrue();
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(e);
        }
    }
}
