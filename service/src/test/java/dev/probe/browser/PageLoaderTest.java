package dev.probe.browser;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.net.URI;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;

class PageLoaderTest {

    private final PageLoader loader = new PageLoader();

    /** These tests open file: URLs, which never reach the network; what is checked is BrowserRequestsTest's subject. */
    private static final RequestGate ALLOW_ALL = new RequestGate() {
        @Override
        public Optional<Refusal> refuse(String url) {
            return Optional.empty();
        }

        @Override
        public Optional<Refusal> refuseConnection(String ipAddress, int port) {
            return Optional.empty();
        }
    };

    @Test
    void causeTakesTheMessageLineFromAPlaywrightError() {
        String playwrightError = """
                Error {
                  message='net::ERR_NAME_NOT_RESOLVED at https://no-such-host.invalid/
                  name='Error
                }
                Call log:
                -   - navigating to "https://no-such-host.invalid/", waiting until "load"
                """;

        assertThat(PageLoader.cause(playwrightError))
                .isEqualTo("net::ERR_NAME_NOT_RESOLVED at https://no-such-host.invalid/");
    }

    @Test
    void causeFallsBackToTheFirstNonBlankLine() {
        assertThat(PageLoader.cause("\n  Timeout 30000ms exceeded.\nCall log: ...")).isEqualTo("Timeout 30000ms exceeded.");
        assertThat(PageLoader.cause(null)).isEqualTo("unknown error");
    }

    @Test
    void reportsEachStageInOrder() throws Exception {
        URI page = PageLoaderTest.class.getResource("/pages/titled.html").toURI();
        List<PageLoader.Stage> stages = new ArrayList<>();

        String title = loader.withPage(page, Duration.ofSeconds(60), ALLOW_ALL, stages::add, p -> p.title());

        assertThat(title).isEqualTo("Probe test page");
        assertThat(stages).containsExactly(
                PageLoader.Stage.STARTING_BROWSER, PageLoader.Stage.LOADING_PAGE, PageLoader.Stage.MEASURING);
    }

    /**
     * hang.html blocks its main thread after load, so the evaluate below never returns by
     * itself. The deadline must kill this browser, end the call with a TimeoutException, and
     * leave the JVM able to run the next audit: the hosted worker goes on to the next job.
     *
     * <p>{@code @Timeout} turns a deadline that never fires into a failure instead of a hang.
     */
    @Test
    @Timeout(value = 90, unit = TimeUnit.SECONDS)
    void theDeadlineKillsTheBrowserAndTheNextAuditStillRuns() throws Exception {
        URI hang = PageLoaderTest.class.getResource("/pages/hang.html").toURI();
        long start = System.nanoTime();

        assertThatThrownBy(() -> loader.withPage(hang, Duration.ofSeconds(5), ALLOW_ALL, stage -> { }, p -> {
            p.waitForTimeout(500);
            return p.evaluate("() => 1");
        })).isInstanceOf(PageLoader.TimeoutException.class);

        assertThat(Duration.ofNanos(System.nanoTime() - start)).isLessThan(Duration.ofSeconds(45));
        URI titled = PageLoaderTest.class.getResource("/pages/titled.html").toURI();
        String title = loader.withPage(titled, Duration.ofSeconds(60), ALLOW_ALL, stage -> { }, p -> p.title());
        assertThat(title).isEqualTo("Probe test page");
    }
}
