package dev.probe.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import dev.probe.ScannerTestSupport;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.WorkerLaunches;
import java.io.IOException;
import java.io.OutputStream;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.json.JsonMapper;

/**
 * The production launcher against a stand-in for Google: one local HTTP server plays both the
 * metadata server (the access token) and the Cloud Run Admin API ({@code jobs.run}). The
 * decisions about when to start a worker run against the real Postgres.
 *
 * <p>The launcher is built by hand (profile prod is not active): the Spring context here only
 * provides the database and its classes.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles({"api", "worker"})
class CloudRunJobLauncherTest {

    private static final String JOB = "projects/probe-test-1/locations/europe-west2/jobs/probe-worker";
    private static final int MAX_RUNNING = 4;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    @Autowired
    JdbcClient db;

    @Autowired
    AuditJobs jobs;

    @Autowired
    WorkerLaunches launches;

    @Autowired
    JsonMapper json;

    private final FakeGoogle google = new FakeGoogle();

    @BeforeEach
    void emptyTheTables() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM worker_launches").update();
    }

    @AfterEach
    void stopGoogle() {
        google.close();
    }

    @Test
    void startsTheJobWithTheMetadataServersToken() {
        jobs.insert("https://one.test/");

        launcher(Duration.ofMinutes(3)).launch();

        assertThat(google.runs()).containsExactly("POST /v2/" + JOB + ":run Bearer token-1");
        assertThat(google.tokenRequests()).containsExactly("Google");
        assertThat(launches.pending()).isEqualTo(1);
    }

    /**
     * The no-storm rule: a burst of submissions while a worker is starting starts no more
     * workers than there are audits waiting, and never more than the global cap.
     */
    @Test
    void aBurstStartsOneWorkerPerWaitingAuditUpToTheCap() {
        CloudRunJobLauncher launcher = launcher(Duration.ofMinutes(3));
        jobs.insert("https://one.test/");
        for (int i = 0; i < 10; i++) {
            launcher.launch();
        }
        assertThat(google.runs()).hasSize(1);

        for (int i = 2; i <= 9; i++) {
            jobs.insert("https://" + i + ".test/");
            launcher.launch();
            launcher.launch();
        }

        assertThat(google.runs()).hasSize(MAX_RUNNING);
        assertThat(launches.pending()).isEqualTo(MAX_RUNNING);
    }

    /** Audits already running count against the cap: their workers are alive and will drain the queue. */
    @Test
    void runningAuditsCountAgainstTheCap() {
        for (int i = 0; i < 6; i++) {
            jobs.insert("https://" + i + ".test/");
        }
        for (int i = 0; i < 3; i++) {
            assertThat(jobs.claim()).isPresent();
        }
        CloudRunJobLauncher launcher = launcher(Duration.ofMinutes(3));

        for (int i = 0; i < 5; i++) {
            launcher.launch();
        }

        assertThat(google.runs()).hasSize(MAX_RUNNING - 3);
    }

    /** Once a worker has started (and is draining), a new submission may start another. */
    @Test
    void aWorkerThatHasStartedMakesRoomForAnother() {
        CloudRunJobLauncher launcher = launcher(Duration.ofMinutes(3));
        jobs.insert("https://one.test/");
        launcher.launch();
        launcher.launch();
        assertThat(google.runs()).hasSize(1);

        launches.started();
        launcher.launch();

        assertThat(google.runs()).hasSize(2);
        assertThat(google.tokenRequests()).as("the token is reused").hasSize(1);
    }

    /** A worker that never started (Cloud Run lost it) stops counting after the grace period. */
    @Test
    void aWorkerThatNeverStartedIsForgottenAfterTheGrace() throws InterruptedException {
        CloudRunJobLauncher launcher = launcher(Duration.ofMillis(200));
        jobs.insert("https://one.test/");
        launcher.launch();
        Thread.sleep(400);

        launcher.launch();

        assertThat(google.runs()).hasSize(2);
        assertThat(launches.pending()).isEqualTo(1);
    }

    /** A refused start is not counted as a worker on its way, so the next try starts one. */
    @Test
    void aFailedStartIsForgottenSoTheNextTryStartsOne() {
        CloudRunJobLauncher launcher = launcher(Duration.ofMinutes(3));
        jobs.insert("https://one.test/");
        google.runStatus.set(403);

        launcher.launch();

        assertThat(google.runs()).hasSize(1);
        assertThat(launches.pending()).isZero();

        google.runStatus.set(200);
        launcher.launch();

        assertThat(google.runs()).hasSize(2);
        assertThat(launches.pending()).isEqualTo(1);
    }

    @Test
    void nothingIsStartedWhenNothingIsQueued() {
        launcher(Duration.ofMinutes(3)).launch();

        assertThat(google.runs()).isEmpty();
    }

    @Test
    void aJobNameInAnyOtherShapeIsRefusedAtStartup() {
        assertThatThrownBy(() -> new CloudRunJobLauncher(launches, "probe-worker", google.uri(), google.uri(),
                Duration.ofMinutes(3), MAX_RUNNING, json, Clock.systemUTC()))
                .isInstanceOf(IllegalArgumentException.class)
                .hasMessageContaining("projects/<project>/locations/<region>/jobs/<job>");
    }

    /** A token is fetched again once it is within five minutes of running out. */
    @Test
    void anExpiringTokenIsFetchedAgain() {
        MutableClock clock = new MutableClock(Instant.parse("2026-11-22T12:00:00Z"));
        CloudRunJobLauncher launcher = new CloudRunJobLauncher(launches, JOB, google.uri(), google.uri(),
                Duration.ofMinutes(3), MAX_RUNNING, json, clock);
        jobs.insert("https://one.test/");
        launcher.launch();
        launches.started();
        clock.now = clock.now.plus(Duration.ofMinutes(56));

        launcher.launch();

        assertThat(google.runs()).containsExactly(
                "POST /v2/" + JOB + ":run Bearer token-1",
                "POST /v2/" + JOB + ":run Bearer token-2");
    }

    private CloudRunJobLauncher launcher(Duration startGrace) {
        return new CloudRunJobLauncher(launches, JOB, google.uri(), google.uri(), startGrace, MAX_RUNNING, json,
                Clock.systemUTC());
    }

    /** The metadata server and the Admin API, on one local port. Tokens last an hour. */
    private static final class FakeGoogle implements AutoCloseable {
        private final HttpServer server;
        private final List<String> runs = new CopyOnWriteArrayList<>();
        private final List<String> tokenRequests = new CopyOnWriteArrayList<>();
        private final AtomicInteger tokens = new AtomicInteger();
        final AtomicInteger runStatus = new AtomicInteger(200);

        FakeGoogle() {
            try {
                server = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), 0), 0);
            } catch (IOException e) {
                throw new IllegalStateException(e);
            }
            server.createContext(CloudRunJobLauncher.TOKEN_PATH, exchange -> {
                tokenRequests.add(String.valueOf(exchange.getRequestHeaders().getFirst("Metadata-Flavor")));
                send(exchange, 200, "{\"access_token\":\"token-" + tokens.incrementAndGet()
                        + "\",\"expires_in\":3599,\"token_type\":\"Bearer\"}");
            });
            server.createContext("/v2/", exchange -> {
                runs.add(exchange.getRequestMethod() + " " + exchange.getRequestURI().getPath() + " "
                        + exchange.getRequestHeaders().getFirst("Authorization"));
                send(exchange, runStatus.get(), runStatus.get() == 200
                        ? "{\"name\":\"projects/probe-test-1/locations/europe-west2/operations/1\"}"
                        : "{\"error\":{\"code\":403,\"message\":\"Permission denied\"}}");
            });
            server.start();
        }

        URI uri() {
            return URI.create("http://127.0.0.1:" + server.getAddress().getPort());
        }

        List<String> runs() {
            return List.copyOf(runs);
        }

        List<String> tokenRequests() {
            return List.copyOf(tokenRequests);
        }

        private static void send(HttpExchange exchange, int status, String body) throws IOException {
            byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, bytes.length);
            try (OutputStream out = exchange.getResponseBody()) {
                out.write(bytes);
            }
        }

        @Override
        public void close() {
            server.stop(0);
        }
    }

    /** A clock a test can move forward. */
    private static final class MutableClock extends Clock {
        Instant now;

        MutableClock(Instant now) {
            this.now = now;
        }

        @Override
        public Instant instant() {
            return now;
        }

        @Override
        public ZoneOffset getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(java.time.ZoneId zone) {
            return this;
        }
    }
}
