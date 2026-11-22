package dev.probe.api;

import dev.probe.jobs.WorkerLaunches;
import dev.probe.jobs.WorkerLauncher;
import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.regex.Pattern;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * The production launcher (profile prod): starts the worker, a Cloud Run Job, when an audit is
 * queued (HANDOFF §5). The worker drains the queue and exits; nothing polls.
 *
 * <p>Starting a job is one HTTPS request to the Cloud Run Admin API ({@code jobs.run}). It is
 * made with Java's own HTTP client rather than Google's client library: one request does not
 * justify a library of tens of megabytes and its dependencies. The request is signed with the
 * API's service account's access token, which Cloud Run's metadata server hands to code running
 * in the container (no key file exists anywhere). The account may only run this one job.
 *
 * <p>{@link WorkerLaunches#reserve} decides first whether one more worker would help, so a burst
 * of submissions starts at most {@code probe.worker.max-running} workers, not one per submission.
 *
 * <p>The request is made before the API answers, not in the background: Cloud Run may slow a
 * container's CPU to almost nothing once its answer is sent. A failure is logged and never
 * reaches the visitor; their audit stays queued, and the next launch (a later submission, or a
 * poll of a queued audit) tries again.
 */
@Component
@Profile("api & prod")
class CloudRunJobLauncher implements WorkerLauncher {

    private static final Logger log = LoggerFactory.getLogger(CloudRunJobLauncher.class);

    /** A job's full name, as the Admin API wants it. */
    private static final Pattern JOB_NAME = Pattern.compile("projects/[a-z][a-z0-9-]{4,28}[a-z0-9]/locations/[a-z0-9-]+/jobs/[a-z][a-z0-9-]*");

    /** Where the metadata server answers with an access token for the container's service account. */
    static final String TOKEN_PATH = "/computeMetadata/v1/instance/service-accounts/default/token";

    /** Used again until this long before it runs out. Tokens last about an hour. */
    private static final Duration TOKEN_MARGIN = Duration.ofMinutes(5);

    private final WorkerLaunches launches;
    private final String job;
    private final URI runApi;
    private final URI metadata;
    private final Duration startGrace;
    private final int maxRunning;
    private final JsonMapper json;
    private final Clock clock;
    private final HttpClient http = HttpClient.newBuilder()
            .connectTimeout(Duration.ofSeconds(3))
            .followRedirects(HttpClient.Redirect.NEVER)
            .build();

    private String token;
    private Instant tokenExpires = Instant.MIN;

    /**
     * @param job {@code probe.launcher.job}: {@code projects/<project>/locations/<region>/jobs/<job>}
     * @param runApi {@code probe.launcher.run-api}: the Admin API's address (a test server in tests)
     * @param metadata {@code probe.launcher.metadata}: the metadata server's address
     * @param startGrace {@code probe.launcher.start-grace}: how long a started worker may take to
     *     start before it is presumed lost
     */
    @Autowired
    CloudRunJobLauncher(WorkerLaunches launches,
            @Value("${probe.launcher.job}") String job,
            @Value("${probe.launcher.run-api:https://run.googleapis.com}") URI runApi,
            @Value("${probe.launcher.metadata:http://metadata.google.internal}") URI metadata,
            @Value("${probe.launcher.start-grace:3m}") Duration startGrace,
            @Value("${probe.worker.max-running}") int maxRunning,
            JsonMapper json) {
        this(launches, job, runApi, metadata, startGrace, maxRunning, json, Clock.systemUTC());
    }

    CloudRunJobLauncher(WorkerLaunches launches, String job, URI runApi, URI metadata, Duration startGrace,
            int maxRunning, JsonMapper json, Clock clock) {
        if (!JOB_NAME.matcher(job).matches()) {
            throw new IllegalArgumentException("probe.launcher.job must look like projects/<project>/locations/<region>/jobs/<job>, not '" + job + "'");
        }
        this.launches = launches;
        this.job = job;
        this.runApi = runApi;
        this.metadata = metadata;
        this.startGrace = startGrace;
        this.maxRunning = maxRunning;
        this.json = json;
        this.clock = clock;
    }

    @Override
    public void launch() {
        Optional<UUID> reservation = launches.reserve(startGrace, maxRunning);
        if (reservation.isEmpty()) {
            log.debug("Not starting a worker: one is already starting, or the cap on running audits is reached");
            return;
        }
        try {
            runJob();
            log.info("Started a worker ({})", job);
        } catch (IOException | RuntimeException e) {
            launches.cancel(reservation.get());
            log.error("Could not start a worker ({}); the audit stays queued until the next try", job, e);
        } catch (InterruptedException e) {
            launches.cancel(reservation.get());
            // Keep the interrupt for whoever is stopping this thread.
            Thread.currentThread().interrupt();
        }
    }

    /** Asks Cloud Run to start one execution of the job, as the job is configured. */
    private void runJob() throws IOException, InterruptedException {
        HttpRequest request = HttpRequest.newBuilder(runApi.resolve("/v2/" + job + ":run"))
                .timeout(Duration.ofSeconds(10))
                .header("Authorization", "Bearer " + token())
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString("{}"))
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IOException("jobs.run answered " + response.statusCode() + ": " + abbreviate(response.body()));
        }
    }

    /**
     * The service account's access token, from the metadata server, kept until shortly before it
     * runs out. {@code synchronized}: one thread at a time, so two requests at once fetch it once.
     */
    private synchronized String token() throws IOException, InterruptedException {
        Instant now = clock.instant();
        if (token != null && now.isBefore(tokenExpires.minus(TOKEN_MARGIN))) {
            return token;
        }
        HttpRequest request = HttpRequest.newBuilder(metadata.resolve(TOKEN_PATH))
                .timeout(Duration.ofSeconds(5))
                // The metadata server answers only requests that carry this header.
                .header("Metadata-Flavor", "Google")
                .GET()
                .build();
        HttpResponse<String> response = http.send(request, HttpResponse.BodyHandlers.ofString());
        if (response.statusCode() != 200) {
            throw new IOException("the metadata server answered " + response.statusCode());
        }
        JsonNode body = json.readTree(response.body());
        String accessToken = body.path("access_token").asString("");
        long expiresIn = body.path("expires_in").asLong(0);
        if (accessToken.isEmpty() || expiresIn <= 0) {
            throw new IOException("the metadata server's answer has no access token");
        }
        token = accessToken;
        tokenExpires = now.plusSeconds(expiresIn);
        return token;
    }

    private static String abbreviate(String text) {
        return text.length() <= 300 ? text : text.substring(0, 300) + "…";
    }
}
