package dev.probe.worker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import dev.probe.ScannerTestSupport;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.Checks;
import dev.probe.jobs.WorkerLaunches;
import java.time.Duration;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;

/**
 * Retention: finished audits older than {@code probe.retention} are deleted, with their reports
 * and screenshots, once the worker has drained the queue. Profiles api and worker, as
 * AuditQueueTest, so no worker drains on its own: the test builds the runner and runs it.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles({"api", "worker"})
class RetentionTest {

    /** The setting itself, so these ages also hold it to 7 days. */
    @Value("${probe.retention}")
    Duration keep;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    @Autowired
    JdbcClient db;

    @Autowired
    AuditJobs jobs;

    @Autowired
    AuditWorker worker;

    @Autowired
    WorkerLaunches launches;

    @Autowired
    Checks checks;

    @BeforeEach
    void emptyTheQueue() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM checks").update();
    }

    @Test
    void deletesOnlyFinishedAuditsOlderThanTheRetention() {
        UUID oldDone = done(8);
        UUID oldFailed = failed(9);
        UUID recentDone = done(6);
        UUID recentFailed = failed(1);
        // However old, an audit not finished is never deleted.
        UUID oldQueued = insert("queued", 60, null, null);
        UUID oldRunning = insert("running", 60, null, UUID.randomUUID());

        assertThat(jobs.deleteFinishedBefore(keep)).isEqualTo(2);

        assertThat(ids()).containsExactlyInAnyOrder(recentDone, recentFailed, oldQueued, oldRunning)
                .doesNotContain(oldDone, oldFailed);
    }

    @Test
    void theWorkerClearsOldAuditsOnceTheQueueIsEmpty() throws Exception {
        UUID old = done(8);
        UUID recent = done(2);

        new WorkerRunner(worker, launches, jobs, checks, keep).run();

        assertThat(ids()).containsExactly(recent).doesNotContain(old);
    }

    /** The privacy page gives a day: a worker that breaks while scanning must not put it off. */
    @Test
    void theWorkerClearsOldAuditsEvenWhenScanningBreaks() {
        UUID old = done(8);
        UUID recent = done(2);
        AuditWorker broken = mock(AuditWorker.class);
        when(broken.maxBrowsers()).thenReturn(1);
        when(broken.drain()).thenThrow(new IllegalStateException("broken on purpose"));

        assertThatThrownBy(() -> new WorkerRunner(broken, launches, jobs, checks, keep).run())
                .hasRootCauseMessage("broken on purpose");

        assertThat(ids()).containsExactly(recent).doesNotContain(old);
    }

    @Test
    void aCheckIsDeletedOnlyOnceItHasNoPagesLeft() throws Exception {
        UUID emptied = check(8);
        attach(done(8), emptied);
        UUID stillHasAPage = check(8);
        attach(done(8), stillHasAPage);
        UUID recent = done(2);
        attach(recent, stillHasAPage);
        // A check younger than the retention is kept, even with no page yet.
        UUID young = check(1);

        new WorkerRunner(worker, launches, jobs, checks, keep).run();

        assertThat(ids()).containsExactly(recent);
        assertThat(db.sql("SELECT id FROM checks").query(UUID.class).list())
                .containsExactlyInAnyOrder(stillHasAPage, young);
    }

    private UUID check(int daysAgo) {
        UUID id = UUID.randomUUID();
        db.sql("INSERT INTO checks (id, url, pages, created_at) VALUES (:id, 'https://example.com/', 5,"
                        + " now() - :days * interval '1 day')")
                .param("id", id)
                .param("days", daysAgo)
                .update();
        return id;
    }

    /** Makes the audit the next page of the check. */
    private void attach(UUID audit, UUID check) {
        db.sql("""
                UPDATE audits SET check_id = :check,
                    check_position = (SELECT count(*) FROM audits WHERE check_id = :check)
                WHERE id = :audit
                """)
                .param("check", check)
                .param("audit", audit)
                .update();
    }

    private UUID done(int daysAgo) {
        return insert("done", daysAgo, null, null);
    }

    private UUID failed(int daysAgo) {
        return insert("failed", daysAgo, "timeout", null);
    }

    /** An audit created and (unless queued or running) finished {@code daysAgo} days ago. */
    private UUID insert(String status, int daysAgo, String failureCode, UUID leaseToken) {
        UUID id = UUID.randomUUID();
        boolean finished = status.equals("done") || status.equals("failed");
        db.sql("""
                INSERT INTO audits (id, url, status, report, screenshot, failure_code, failure_message,
                                    lease_token, lease_until, created_at, finished_at)
                VALUES (:id, 'https://example.com/', CAST(:status AS text),
                        CASE WHEN CAST(:status AS text) = 'done' THEN '{}'::jsonb END,
                        CASE WHEN CAST(:status AS text) = 'done' THEN '\\xff'::bytea END,
                        CAST(:failureCode AS text), CASE WHEN CAST(:failureCode AS text) IS NOT NULL THEN 'too slow' END,
                        CAST(:leaseToken AS uuid), CASE WHEN CAST(:leaseToken AS uuid) IS NOT NULL THEN now() + interval '5 minutes' END,
                        now() - :days * interval '1 day',
                        CASE WHEN CAST(:finished AS boolean) THEN now() - :days * interval '1 day' END)
                """)
                .param("id", id)
                .param("status", status)
                .param("failureCode", failureCode)
                .param("leaseToken", leaseToken)
                .param("days", daysAgo)
                .param("finished", finished)
                .update();
        return id;
    }

    private java.util.List<UUID> ids() {
        return db.sql("SELECT id FROM audits").query(UUID.class).list();
    }
}
