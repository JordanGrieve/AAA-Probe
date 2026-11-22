package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.audit.PageAudit;
import dev.probe.browser.PageLoader;
import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.worker.AuditWorker;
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
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.test.context.SpringBootTest;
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
    }

    /**
     * While one worker holds its claim's row lock (its transaction still open), a second worker
     * claiming at the same moment gets the other audit at once: it neither waits for the lock
     * nor takes the same row. This is what {@code FOR UPDATE SKIP LOCKED} is for.
     */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void aSecondWorkerSkipsAnAuditAnotherIsClaiming() throws Exception {
        UUID older = jobs.insert("https://one.test/");
        UUID newer = jobs.insert("https://two.test/");
        CountDownLatch firstHasClaimed = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        ExecutorService threads = Executors.newFixedThreadPool(2);
        try {
            Future<Optional<AuditJobs.Claim>> first = threads.submit(() -> transaction.execute(status -> {
                Optional<AuditJobs.Claim> claim = jobs.claim();
                firstHasClaimed.countDown();
                await(release);
                return claim;
            }));
            assertThat(firstHasClaimed.await(20, TimeUnit.SECONDS)).isTrue();

            Future<Optional<AuditJobs.Claim>> second = threads.submit(() -> jobs.claim());
            Optional<AuditJobs.Claim> secondClaim = second.get(10, TimeUnit.SECONDS);
            release.countDown();
            Optional<AuditJobs.Claim> firstClaim = first.get(10, TimeUnit.SECONDS);

            assertThat(firstClaim.map(AuditJobs.Claim::id)).hasValue(older);
            assertThat(secondClaim.map(AuditJobs.Claim::id)).hasValue(newer);
        } finally {
            release.countDown();
            threads.shutdownNow();
        }
    }

    /** Many workers racing for many audits: each audit is claimed exactly once. */
    @Test
    @Timeout(value = 60, unit = TimeUnit.SECONDS)
    void manyWorkersNeverClaimTheSameAudit() throws Exception {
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
                for (Optional<AuditJobs.Claim> c = jobs.claim(); c.isPresent(); c = jobs.claim()) {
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
     * (probe.worker.max-attempts, 3) it fails as internal instead: the dead letter.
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
        AuditJobs.Claim third = jobs.claim().orElseThrow();
        assertThat(third.attempt()).isEqualTo(3);
        expireLease(id);

        assertThat(jobs.claim()).as("no fourth attempt").isEmpty();
        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("internal");
        assertThat(audit.attemptCount()).isEqualTo(3);
        assertThat(audit.finishedAt()).isNotNull();
    }

    /**
     * hang.html blocks its main thread after load. The worker's deadline kills that browser and
     * the audit fails with code timeout, while the stage it reached is visible during the wait.
     */
    @Test
    @Timeout(value = 120, unit = TimeUnit.SECONDS)
    void aPageThatHangsFailsWithTimeout() throws Exception {
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(5));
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
        assertThat(audit.failureMessage()).isEqualTo("10.0.0.1 points to a private address, which Probe doesn't scan.");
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
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, json, Duration.ofSeconds(60));

        assertThat(worker.drain()).isEqualTo(1);

        AuditJobs.Audit audit = jobs.find(id).orElseThrow();
        assertThat(audit.status()).isEqualTo("failed");
        assertThat(audit.failureCode()).isEqualTo("blocked-address");
        assertThat(audit.failureMessage()).isEqualTo("10.0.0.1 points to a private address, which Probe doesn't scan.");
        assertThat(audit.report()).isNull();
        assertThat(audit.hasScreenshot()).isFalse();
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
