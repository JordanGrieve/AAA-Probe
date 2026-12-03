package dev.probe.browser;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import org.junit.jupiter.api.Test;

/** What of a URL a log line may carry: the scheme, host and port, nothing after them. */
class LoggedUrlTest {

    @Test
    void keepsTheSchemeHostAndPortOnly() {
        assertThat(LoggedUrl.of("https://example.com/reset?token=abc123#top")).isEqualTo("https://example.com");
        assertThat(LoggedUrl.of("http://127.0.0.1:8080/a/b?c=d")).isEqualTo("http://127.0.0.1:8080");
        assertThat(LoggedUrl.of(URI.create("https://[2001:db8::1]/x?y=z"))).isEqualTo("https://[2001:db8::1]");
        // Java gives no host for a name with an underscore in it; browsers load it anyway.
        assertThat(LoggedUrl.of("https://under_score.example.com/x?y=z")).isEqualTo("https://under_score.example.com");
    }

    @Test
    void dropsAUserNameAndPassword() {
        assertThat(LoggedUrl.of("https://alice:hunter2@example.com/")).isEqualTo("https://example.com");
    }

    /** A data: or blob: URL has no host; what follows the scheme can be anything the page wrote. */
    @Test
    void aUrlWithNoHostKeepsOnlyItsScheme() {
        assertThat(LoggedUrl.of("data:text/plain,alice@example.com")).isEqualTo("data:");
        assertThat(LoggedUrl.of("mailto:alice@example.com")).isEqualTo("mailto:");
    }

    @Test
    void somethingThatIsNotAUrlIsNotRepeated() {
        assertThat(LoggedUrl.of("not a url ?token=abc123")).isEqualTo("(not a URL)");
        assertThat(LoggedUrl.of("/relative/path?token=abc123")).isEqualTo("(not a URL)");
        assertThat(LoggedUrl.of((String) null)).isEqualTo("(not a URL)");
    }
}
