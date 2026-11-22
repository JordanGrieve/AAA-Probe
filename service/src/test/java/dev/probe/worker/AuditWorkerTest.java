package dev.probe.worker;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import dev.probe.browser.PageLoader;
import dev.probe.jobs.AuditJobs;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;

/**
 * The worker's start-up checks. Nothing here touches the database: the queue's class is built
 * with no connection, which these checks never use.
 */
class AuditWorkerTest {

    private static final Duration TIMEOUT = Duration.ofSeconds(120);
    private final AuditJobs jobs = new AuditJobs(null, null, Duration.ofMinutes(5), 3, 4, Duration.ofMinutes(10));

    /** Production (probe.worker.require-proxy) never scans without the egress proxy. */
    @Test
    void inProductionTheWorkerWillNotStartWithoutTheProxy() {
        PageLoader direct = new PageLoader(PageLoader.Limits.DEFAULT, List.of(), PageLoader.Browsing.of("", true));

        assertThatThrownBy(() -> new AuditWorker(jobs, null, direct, null, null, TIMEOUT, 1, true))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("egress proxy");
    }

    @Test
    void withTheProxyItStarts() {
        PageLoader proxied = new PageLoader(PageLoader.Limits.DEFAULT, List.of(),
                PageLoader.Browsing.of("http://127.0.0.1:4750", true));

        assertThat(new AuditWorker(jobs, null, proxied, null, null, TIMEOUT, 1, true).maxBrowsers()).isEqualTo(1);
    }

    /** On a developer's machine (no prod profile) the proxy is optional, as before. */
    @Test
    void elsewhereTheProxyIsOptional() {
        assertThat(new AuditWorker(jobs, null, new PageLoader(), null, null, TIMEOUT, 1, false).maxBrowsers()).isEqualTo(1);
    }
}
