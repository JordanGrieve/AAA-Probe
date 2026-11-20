package dev.probe.cli;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.browser.PageLoader;
import java.io.ByteArrayOutputStream;
import java.io.PrintStream;
import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** Argument handling. None of these cases reach the browser. */
class ProbeCliTest {

    private final ByteArrayOutputStream out = new ByteArrayOutputStream();
    private final ByteArrayOutputStream err = new ByteArrayOutputStream();
    private final ProbeCli cli = new ProbeCli(new PageLoader());

    private int run(String... args) {
        return cli.execute(
                args,
                new PrintStream(out, true, StandardCharsets.UTF_8),
                new PrintStream(err, true, StandardCharsets.UTF_8));
    }

    @Test
    void noArgumentsPrintsUsageAndExitsWithUsageCode() {
        assertThat(run()).isEqualTo(ProbeCli.EXIT_USAGE);
        assertThat(err.toString(StandardCharsets.UTF_8).strip()).isEqualTo(ProbeCli.USAGE);
        assertThat(out.toString(StandardCharsets.UTF_8)).isEmpty();
    }

    @Test
    void twoArgumentsAreRejected() {
        assertThat(run("https://a.example", "https://b.example")).isEqualTo(ProbeCli.EXIT_USAGE);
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
