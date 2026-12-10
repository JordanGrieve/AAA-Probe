package dev.probe;

import static org.assertj.core.api.Assertions.assertThat;

import com.microsoft.playwright.Page;
import dev.probe.audit.PageAudit;
import dev.probe.browser.PageLoader;
import dev.probe.guard.UrlGuard;
import dev.probe.jobs.AuditJobs;
import dev.probe.jobs.Checks;
import dev.probe.probes.pages.SitePagesProbe;
import dev.probe.worker.AuditWorker;
import dev.probe.worker.CheckPages;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.ActiveProfiles;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * A check of more than one page, end to end over real HTTP as the viewer calls it: profile local
 * (the API and an in-process worker), a real Postgres, a real Chromium, and {@link PageServer},
 * whose /sitemap.xml lists five of its pages and the cloud metadata server's address.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT, properties = {
        "probe.api.rate-limit.max=1000", "probe.api.rate-limit.daily-max=1000", "probe.api.site-limit.daily-max=50",
        "probe.api.daily-limit=200"})
@ActiveProfiles("local")
@Import(ScannerTestSupport.LetThePageServerThrough.class)
class MultiPageCheckTest {

    private static final JsonMapper JSON = JsonMapper.builder().build();
    /** Five small pages one after another, each a few seconds. */
    private static final Duration CHECK_WAIT = Duration.ofSeconds(240);
    private static final int SITE_LIMIT = 50;
    private static final int EVERYONE_LIMIT = 200;

    @DynamicPropertySource
    static void database(DynamicPropertyRegistry registry) {
        ScannerTestSupport.database(registry);
    }

    @LocalServerPort
    int port;

    @Autowired
    JdbcClient db;

    @Autowired
    Checks checks;

    @Autowired
    AuditJobs jobs;

    @Autowired
    UrlGuard guard;

    @Autowired
    PageLoader pageLoader;

    @Autowired
    PageAudit pageAudit;

    private final HttpClient http = HttpClient.newHttpClient();

    @BeforeEach
    void emptyTheQueue() {
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM checks").update();
        db.sql("DELETE FROM rate_limits").update();
    }

    /** As ScanApiTest: lets the in-process worker finish before the next test shares the database. */
    @AfterEach
    void waitForTheWorker() throws InterruptedException {
        db.sql("DELETE FROM audits WHERE status = 'queued'").update();
        long deadline = System.nanoTime() + CHECK_WAIT.toNanos();
        while (db.sql("SELECT count(*) FROM audits WHERE status = 'running'").query(Long.class).single() > 0
                && System.nanoTime() < deadline) {
            Thread.sleep(100);
        }
        db.sql("DELETE FROM audits").update();
        db.sql("DELETE FROM checks").update();
    }

    @Test
    void aCheckScansTheAddressGivenThenFourPagesFromTheSitemap() throws Exception {
        String start = PageServer.url("/pages/titled.html");
        JsonNode check;
        String first;
        String checkId;
        // The sitemap also lists an internal service on 127.0.0.1: nothing may ever reach it.
        try (PrivateServer trap = new PrivateServer()) {
            PageServer.SITEMAP_EXTRA.add(trap.origin() + "/admin/");
            HttpResponse<String> submitted = post("{\"url\": \"" + start + "\", \"pages\": 5}");

            assertThat(submitted.statusCode()).isEqualTo(202);
            JsonNode body = JSON.readTree(submitted.body());
            first = body.get("id").asString();
            checkId = body.get("check").asString();
            assertThat(UUID.fromString(checkId)).isNotNull();

            check = waitUntilDone(checkId);
            assertThat(trap.hits()).isEmpty();
        } finally {
            PageServer.SITEMAP_EXTRA.clear();
        }
        assertThat(check.get("id").asString()).isEqualTo(checkId);
        assertThat(check.get("url").asString()).isEqualTo(start);
        assertThat(check.get("pages").asInt()).isEqualTo(5);
        assertThat(check.get("foundIn").asString()).isEqualTo("sitemap");
        assertThat(check.get("stoppedBy").isNull()).isTrue();
        List<String> urls = new ArrayList<>();
        for (JsonNode page : check.get("audits")) {
            urls.add(page.get("url").asString());
            assertThat(page.get("status").asString()).as("page %s", page).isEqualTo("done");
        }
        // The address given first, then the sitemap's pages in its order: never the given one
        // again, and never the metadata server or the internal service, which aren't on the site.
        assertThat(urls).containsExactly(start, start + "?page=2", start + "?page=3", start + "?page=4", start + "?page=5");
        assertThat(check.get("audits").get(0).get("id").asString()).isEqualTo(first);

        // Each page has its own full audit, at its own address.
        JsonNode second = get("/v1/audits/" + check.get("audits").get(1).get("id").asString());
        assertThat(second.get("status").asString()).isEqualTo("done");
        assertThat(second.at("/report/target/title").asString()).isEqualTo("Probe test page");

        // Every page counted as one scan of the site.
        assertThat(siteCount()).isEqualTo(5);
    }

    @Test
    void theSameCheckWithinTheHourStartsNothing() throws Exception {
        String body = "{\"url\": \"" + PageServer.url("/pages/titled.html") + "\", \"pages\": 5}";
        JsonNode first = JSON.readTree(post(body).body());
        HttpResponse<String> again = post(body);

        assertThat(again.statusCode()).isEqualTo(200);
        assertThat(JSON.readTree(again.body()).get("check").asString()).isEqualTo(first.get("check").asString());
        // A single page of the same address is the page's own scan, not the check.
        HttpResponse<String> single = post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\"}");
        assertThat(JSON.readTree(single.body()).get("check").isNull()).isTrue();
        waitUntilDone(first.get("check").asString());
    }

    @Test
    void theSitesDailyLimitStopsPagesBeingAdded() throws Exception {
        // The site has three scans left today: the address given takes one, and two more pages fit.
        db.sql("""
                INSERT INTO rate_limits (client, window_start, count)
                VALUES ('site:127.0.0.1', to_timestamp(floor(extract(epoch FROM now()) / 86400) * 86400), :count)
                """)
                .param("count", SITE_LIMIT - 3)
                .update();

        JsonNode body = JSON.readTree(post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\", \"pages\": 5}").body());
        JsonNode check = waitUntilDone(body.get("check").asString());

        assertThat(check.get("audits")).hasSize(3);
        assertThat(check.get("foundIn").asString()).isEqualTo("sitemap");
        assertThat(check.get("stoppedBy").asString()).isEqualTo("site");
    }

    @Test
    void everyonesDailyLimitStopsPagesBeingAddedToo() throws Exception {
        // Everyone together has one scan left today: the address given takes it.
        db.sql("""
                INSERT INTO rate_limits (client, window_start, count)
                VALUES ('everyone', to_timestamp(floor(extract(epoch FROM now()) / 86400) * 86400), :count)
                """)
                .param("count", EVERYONE_LIMIT - 1)
                .update();

        JsonNode body = JSON.readTree(post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\", \"pages\": 5}").body());
        JsonNode check = waitUntilDone(body.get("check").asString());

        assertThat(check.get("audits")).hasSize(1);
        assertThat(check.get("stoppedBy").asString()).isEqualTo("daily");
    }

    @Test
    void aWorkerThatLostItsClaimStoresNothingQueuesNothingAndCountsNothing() {
        AuditJobs.Submitted submitted = checks.insert(PageServer.url("/pages/titled.html"), 5);
        AuditJobs.Claim lost = new AuditJobs.Claim(submitted.id(), PageServer.url("/pages/titled.html"), 1, UUID.randomUUID(),
                submitted.check(), 0, 5);

        boolean stored = checks.finishFirstPage(lost, () -> false,
                List.of(URI.create(PageServer.url("/pages/titled.html?page=2"))), Checks.FoundIn.SITEMAP,
                new Checks.Limits(SITE_LIMIT, EVERYONE_LIMIT, 1000, 3600));

        assertThat(stored).isFalse();
        assertThat(db.sql("SELECT count(*) FROM audits").query(Long.class).single()).isEqualTo(1);
        assertThat(db.sql("SELECT found_in FROM checks").query(String.class).optional()).isEmpty();
        assertThat(db.sql("SELECT count(*) FROM rate_limits").query(Long.class).single()).isZero();
    }

    @Test
    void theMonthsWorkerTimeUsedUpStopsPagesBeingAdded() {
        AuditJobs.Submitted submitted = checks.insert(PageServer.url("/pages/titled.html"), 5);
        AuditJobs.Claim claim = new AuditJobs.Claim(submitted.id(), PageServer.url("/pages/titled.html"), 1, UUID.randomUUID(),
                submitted.check(), 0, 5);
        db.sql("""
                INSERT INTO rate_limits (client, window_start, count)
                VALUES ('month:worker-seconds', date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC', 3600)
                """).update();

        boolean stored = checks.finishFirstPage(claim, () -> true,
                List.of(URI.create(PageServer.url("/pages/titled.html?page=2"))), Checks.FoundIn.SITEMAP,
                new Checks.Limits(SITE_LIMIT, EVERYONE_LIMIT, 1000, 3600));

        assertThat(stored).isTrue();
        assertThat(db.sql("SELECT count(*) FROM audits").query(Long.class).single()).isEqualTo(1);
        assertThat(db.sql("SELECT stopped_by FROM checks").query(String.class).single()).isEqualTo("daily");
    }

    /**
     * The deadline runs out while the first page is reading the site's other pages (here a read
     * that never ends, as a sitemap's slow redirect chain could be): the page's report, already
     * made, is kept, and the site counts as unread rather than the page as timed out.
     */
    @Test
    void runningOutOfTimeReadingTheSiteKeepsTheFirstPagesReport() {
        AtomicBoolean started = new AtomicBoolean();
        SitePagesProbe hangs = new SitePagesProbe(JSON) {
            @Override
            public SitePagesProbe.Found read(Page page) {
                started.set(true);
                page.waitForTimeout(600_000);
                return null;
            }
        };
        CheckPages checkPages = new CheckPages(hangs, checks, guard, SITE_LIMIT, EVERYONE_LIMIT, 1000, Duration.ofHours(20));
        // Long enough for the page and the 30 seconds the read needs to start; then the deadline.
        Duration timeout = Duration.ofSeconds(45);
        AuditWorker worker = new AuditWorker(jobs, guard, pageLoader, pageAudit, JSON, timeout, 1, false, checkPages);
        AuditJobs.Submitted submitted = checks.insert(PageServer.url("/pages/titled.html"), 5);

        assertThat(worker.runNext()).isTrue();
        // Otherwise the read was skipped for lack of time, which keeps the report for free.
        assertThat(started).isTrue();

        JsonNode audit = JSON.readTree(db.sql("SELECT json_build_object('status', status, 'title', report->'target'->>'title')::text"
                + " FROM audits WHERE id = :id").param("id", submitted.id()).query(String.class).single());
        assertThat(audit.get("status").asString()).isEqualTo("done");
        assertThat(audit.get("title").asString()).isEqualTo("Probe test page");
        assertThat(db.sql("SELECT found_in FROM checks WHERE id = :id").param("id", submitted.check())
                .query(String.class).single()).isEqualTo("unread");
    }

    @Test
    void whileTheFirstPageIsWaitingTheCheckIsRunning() throws Exception {
        AuditJobs.Submitted submitted = checks.insert(PageServer.url("/pages/titled.html"), 5);
        JsonNode check = get("/v1/checks/" + submitted.check());
        assertThat(check.get("status").asString()).isEqualTo("running");
        assertThat(check.get("audits")).hasSize(1);
        assertThat(check.get("foundIn").isNull()).isTrue();
    }

    /**
     * A first page finished by a worker that knows nothing of checks (one on the previous image,
     * during a release) never sets found_in: the check is running for a short while, then done.
     */
    @Test
    void aFirstPageFinishedWithoutLookingEndsItsCheckAfterAWhile() throws Exception {
        AuditJobs.Submitted recent = checks.insert(PageServer.url("/pages/titled.html"), 5);
        AuditJobs.Submitted old = checks.insert(PageServer.url("/pages/titled.html?old"), 5);
        db.sql("UPDATE audits SET status = 'done', finished_at = now() WHERE id = :id").param("id", recent.id()).update();
        db.sql("UPDATE audits SET status = 'done', finished_at = now() - interval '3 minutes' WHERE id = :id")
                .param("id", old.id()).update();

        assertThat(get("/v1/checks/" + recent.check()).get("status").asString()).isEqualTo("running");
        assertThat(get("/v1/checks/" + old.check()).get("status").asString()).isEqualTo("done");
    }

    @Test
    void aCheckWhoseFirstPageFailsIsDoneWithNoOtherPages() throws Exception {
        // A file to save, not a page to show: the page can't load.
        JsonNode body = JSON.readTree(post("{\"url\": \"" + PageServer.url("/download") + "\", \"pages\": 5}").body());
        JsonNode check = waitUntilDone(body.get("check").asString());

        assertThat(check.get("audits")).hasSize(1);
        assertThat(check.get("foundIn").isNull()).isTrue();
    }

    @Test
    void askingForMoreThanFivePagesOrNoneIsRefused() throws Exception {
        for (String pages : List.of("6", "0", "-1", "2.5", "\"2\"", "\"five\"", "[5]", "99999999999")) {
            HttpResponse<String> refused = post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\", \"pages\": " + pages + "}");
            assertThat(refused.statusCode()).as("pages %s", pages).isEqualTo(400);
        }
        HttpResponse<String> six = post("{\"url\": \"" + PageServer.url("/pages/titled.html") + "\", \"pages\": 6}");
        assertThat(JSON.readTree(six.body()).get("error").asString()).isEqualTo("invalid-pages");
        assertThat(db.sql("SELECT count(*) FROM audits").query(Long.class).single()).isZero();
    }

    @Test
    void anUnknownCheckIsNotFound() throws Exception {
        HttpResponse<String> response = http.send(request("/v1/checks/" + UUID.randomUUID()).build(),
                HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).isEqualTo(404);
        assertThat(JSON.readTree(response.body()).get("message").asString()).isEqualTo("There's no check with that id.");

        // Not an id at all, and a check whose pages retention has already deleted: the same answer.
        UUID emptied = UUID.randomUUID();
        db.sql("INSERT INTO checks (id, url, pages) VALUES (:id, 'https://example.com/', 5)").param("id", emptied).update();
        for (String id : List.of("not-a-uuid", emptied.toString())) {
            HttpResponse<String> other = http.send(request("/v1/checks/" + id).build(), HttpResponse.BodyHandlers.ofString());
            assertThat(other.statusCode()).as(id).isEqualTo(404);
            assertThat(JSON.readTree(other.body()).get("message").asString()).as(id).isEqualTo("There's no check with that id.");
        }
    }

    private long siteCount() {
        return db.sql("SELECT coalesce(sum(count), 0) FROM rate_limits WHERE client = 'site:127.0.0.1'")
                .query(Long.class).single();
    }

    private HttpRequest.Builder request(String path) {
        return HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + path)).timeout(Duration.ofSeconds(30));
    }

    private HttpResponse<String> post(String body) throws Exception {
        return http.send(request("/v1/audits")
                        .header("Content-Type", "application/json")
                        .POST(HttpRequest.BodyPublishers.ofString(body))
                        .build(),
                HttpResponse.BodyHandlers.ofString());
    }

    private JsonNode get(String path) throws Exception {
        HttpResponse<String> response = http.send(request(path).build(), HttpResponse.BodyHandlers.ofString());
        assertThat(response.statusCode()).as(response.body()).isEqualTo(200);
        return JSON.readTree(response.body());
    }

    /** Polls the check as the viewer will, until it is done. */
    private JsonNode waitUntilDone(String checkId) throws Exception {
        long deadline = System.nanoTime() + CHECK_WAIT.toNanos();
        JsonNode check;
        do {
            Thread.sleep(250);
            check = get("/v1/checks/" + checkId);
        } while (check.get("status").asString().equals("running") && System.nanoTime() < deadline);
        assertThat(check.get("status").asString()).as("check %s", check).isEqualTo("done");
        return check;
    }
}
