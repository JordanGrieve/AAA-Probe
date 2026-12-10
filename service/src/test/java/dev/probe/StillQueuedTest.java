package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.Checks;
import dev.probe.jobs.WorkerLauncher;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * A poll of an audit that has waited in the queue for a while asks the launcher again, so an
 * audit whose worker never started (the start failed, or Cloud Run lost it) is not stuck. The
 * launcher itself decides whether a worker is really needed (WorkerLaunches).
 *
 * <p>{@code @MockitoBean} replaces the launcher with a stand-in that records its calls.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ActiveProfiles("api")
class StillQueuedTest {

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    @LocalServerPort
    int port;

    @Autowired
    JdbcClient db;

    @Autowired
    AuditJobs jobs;

    @Autowired
    Checks checks;

    @MockitoBean
    WorkerLauncher launcher;

    @BeforeEach
    void emptyTheQueue() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM checks").update();
    }

    @Test
    void pollingAnAuditQueuedForAWhileAsksForAWorker() throws Exception {
        UUID id = jobs.insert("https://one.test/");
        db.sql("UPDATE audits SET created_at = now() - interval '1 minute' WHERE id = :id").param("id", id).update();

        assertThat(get(id)).isEqualTo(200);

        verify(launcher).launch();
    }

    @Test
    void pollingAFreshAuditDoesNot() throws Exception {
        UUID id = jobs.insert("https://one.test/");

        assertThat(get(id)).isEqualTo(200);

        verify(launcher, never()).launch();
    }

    @Test
    void pollingACheckQueuedForAWhileAsksForAWorker() throws Exception {
        AuditJobs.Submitted check = oneMinuteOldCheck();

        assertThat(get("/v1/checks/" + check.check())).isEqualTo(200);

        verify(launcher).launch();
    }

    /**
     * A worker that is scanning one of a check's pages goes on to the rest, which wait their
     * turn for minutes. Each start counts towards the tripwire that closes the API (40 worker
     * runs an hour), so watching a check must not start more.
     */
    @Test
    void pollingACheckWithAPageBeingScannedDoesNot() throws Exception {
        AuditJobs.Submitted check = oneMinuteOldCheck();
        addRunningPage(check, "1 minute");

        assertThat(get("/v1/checks/" + check.check())).isEqualTo(200);

        verify(launcher, never()).launch();
    }

    @Test
    void pollingACheckWhoseWorkerWasLostAsksForAnother() throws Exception {
        AuditJobs.Submitted check = oneMinuteOldCheck();
        addRunningPage(check, "-1 minute");

        assertThat(get("/v1/checks/" + check.check())).isEqualTo(200);

        verify(launcher).launch();
    }

    /** Its page queued a minute ago. */
    private AuditJobs.Submitted oneMinuteOldCheck() {
        AuditJobs.Submitted check = checks.insert("https://one.test/", 5);
        db.sql("UPDATE audits SET created_at = now() - interval '1 minute' WHERE id = :id").param("id", check.id()).update();
        return check;
    }

    /** Another of the check's pages, claimed by a worker whose lease ends this long from now. */
    private void addRunningPage(AuditJobs.Submitted check, String leaseLeft) {
        UUID page = jobs.insert("https://one.test/two/");
        db.sql("""
                UPDATE audits SET status = 'running', check_id = :check, check_position = 1, lease_token = :token,
                                  lease_until = now() + CAST(:left AS interval)
                WHERE id = :id
                """)
                .param("check", check.check()).param("token", UUID.randomUUID()).param("left", leaseLeft).param("id", page)
                .update();
    }

    private int get(UUID id) throws Exception {
        return get("/v1/audits/" + id);
    }

    private int get(String path) throws Exception {
        try (HttpClient http = HttpClient.newHttpClient()) {
            return http.send(HttpRequest.newBuilder(URI.create("http://localhost:" + port + path)).build(),
                    HttpResponse.BodyHandlers.discarding()).statusCode();
        }
    }
}
