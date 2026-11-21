package dev.probe.cli;

import static org.assertj.core.api.Assertions.assertThat;

import com.microsoft.playwright.Page;
import com.microsoft.playwright.PlaywrightException;
import dev.probe.audit.AxeAudit;
import dev.probe.audit.ContrastAudit;
import dev.probe.audit.PageAudit;
import dev.probe.browser.PageEvidence;
import dev.probe.browser.PageLoader;
import dev.probe.browser.PageSettler;
import dev.probe.probes.axe.AxeProbe;
import dev.probe.probes.contrast.ContrastProbe;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.nio.file.Path;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

/** Argument handling. None of these cases reach the browser. */
class ProbeCliTest {

    private final ByteArrayOutputStream out = new ByteArrayOutputStream();
    private final ByteArrayOutputStream err = new ByteArrayOutputStream();
    private final JsonMapper json = JsonMapper.builder().build();
    private final PageAudit audit = new PageAudit(new PageSettler(), new AxeAudit(new AxeProbe(json)),
            new ContrastAudit(new ContrastProbe(json)), new PageEvidence());
    private final ProbeCli cli = new ProbeCli(new PageLoader(), audit, json, Duration.ofSeconds(120));

    private int run(String... args) {
        return cli.execute(
                args,
                new PrintStream(out, true, StandardCharsets.UTF_8),
                new PrintStream(err, true, StandardCharsets.UTF_8));
    }

    /**
     * At the deadline the watchdog kills the browser, and the Playwright call that was hanging
     * then throws. That used to be reported as "Could not load" with exit code 1, racing the
     * watchdog's own exit with 3; CI caught it. A timeout must always come out as a timeout.
     */
    @Test
    void aBrowserKilledAtTheDeadlineIsATimeoutNotALoadFailure() {
        CountDownLatch deadlinePassed = new CountDownLatch(1);
        PageLoader hangsUntilTheBrowserIsKilled = new PageLoader() {
            @Override
            public <T> T withPage(URI url, Function<Page, T> work) {
                try {
                    deadlinePassed.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException e) {
                    Thread.currentThread().interrupt();
                }
                throw new PlaywrightException("Target page, context or browser has been closed");
            }
        };
        ProbeCli timingOut = new ProbeCli(hangsUntilTheBrowserIsKilled, audit, json,
                Duration.ofMillis(100), stderr -> deadlinePassed.countDown());

        int code = timingOut.execute(new String[] {"https://slow.example"},
                new PrintStream(out, true, StandardCharsets.UTF_8), new PrintStream(err, true, StandardCharsets.UTF_8));

        assertThat(code).isEqualTo(ProbeCli.EXIT_TIMEOUT);
        assertThat(err.toString(StandardCharsets.UTF_8)).doesNotContain("Could not load");
        assertThat(out.toString(StandardCharsets.UTF_8)).isEmpty();
    }

    @Test
    void noArgumentsPrintsUsageAndExitsWithUsageCode() {
        assertThat(run()).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8).strip()).isEqualTo(ProbeCli.USAGE);
        assertThat(out.toString(StandardCharsets.UTF_8)).isEmpty();
    }

    @Test
    void outputIsUtf8WhateverThePlatformCodePage() {
        ByteArrayOutputStream bytes = new ByteArrayOutputStream();

        ProbeCli.utf8(bytes).print("…é");

        // "…" is E2 80 A6 and "é" is C3 A9 in UTF-8. In cp1252 they would be 85 and E9.
        assertThat(bytes.toByteArray()).containsExactly(0xE2, 0x80, 0xA6, 0xC3, 0xA9);
    }

    @Test
    void twoArgumentsAreRejected() {
        assertThat(run("https://a.example", "https://b.example")).isEqualTo(ProbeCli.EXIT_USAGE);
    }

    /** Each of these fails on its arguments, before any browser starts. */
    @ParameterizedTest
    @ValueSource(strings = {
        "https://a.example --screenshot",
        "--screenshot",
        "https://a.example --screenshot --other",
        "https://a.example --screenshot a.jpg --screenshot b.jpg",
        "--screenshot a.jpg",
        "https://a.example --shot a.jpg"})
    void screenshotWithoutAFileOrAUrlIsAUsageError(String line) {
        assertThat(run(line.split(" "))).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains(ProbeCli.USAGE);
        assertThat(out.toString(StandardCharsets.UTF_8)).isEmpty();
    }

    @Test
    void screenshotWithoutAValueSaysSo() {
        assertThat(run("https://a.example", "--screenshot")).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).startsWith("--screenshot needs a file name");
    }

    @Test
    void screenshotIntoAFolderIsAUsageError(@TempDir Path folder) {
        assertThat(run("https://a.example", "--screenshot", folder.toString())).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).startsWith("--screenshot needs a file, not a folder");
    }

    @Test
    void theScreenshotOptionMayComeBeforeOrAfterTheUrl() {
        assertThat(ProbeCli.AuditArgs.parse(new String[] {"--screenshot", "a.jpg", "https://a.example"}, System.err))
                .contains(new ProbeCli.AuditArgs("https://a.example", Path.of("a.jpg")));
        assertThat(ProbeCli.AuditArgs.parse(new String[] {"https://a.example", "--screenshot", "a.jpg"}, System.err))
                .contains(new ProbeCli.AuditArgs("https://a.example", Path.of("a.jpg")));
        assertThat(ProbeCli.AuditArgs.parse(new String[] {"https://a.example"}, System.err))
                .contains(new ProbeCli.AuditArgs("https://a.example", null));
    }

    /** @ParameterizedTest runs the same test once per value, like test.each in Jest. */
    @ParameterizedTest
    @ValueSource(strings = {"example.com", "ftp://example.com", "javascript:alert(1)", "not a url", ""})
    void rejectsAnythingButAnAbsoluteHttpHttpsOrFileUrl(String raw) {
        assertThat(run(raw)).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8)).contains("Not an http, https or file URL");
        assertThat(out.toString(StandardCharsets.UTF_8)).isEmpty();
    }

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

        assertThat(ProbeCli.cause(playwrightError))
                .isEqualTo("net::ERR_NAME_NOT_RESOLVED at https://no-such-host.invalid/");
    }

    @Test
    void causeFallsBackToTheFirstNonBlankLine() {
        assertThat(ProbeCli.cause("\n  Timeout 30000ms exceeded.\nCall log: ...")).isEqualTo("Timeout 30000ms exceeded.");
        assertThat(ProbeCli.cause(null)).isEqualTo("unknown error");
    }

    @ParameterizedTest
    @ValueSource(strings = {"https://example.com", "HTTP://example.com/path?q=1", "file:///C:/site/index.html"})
    void acceptsHttpHttpsAndFileUrls(String raw) {
        assertThat(ProbeCli.parseUrl(raw)).isPresent();
    }
}
