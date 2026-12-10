package dev.probe.api;

import static org.assertj.core.api.Assertions.assertThat;

import dev.probe.jobs.RateLimits;
import java.net.URI;
import org.junit.jupiter.api.Test;

/** How the limits name a site, and how a 429 says how long to wait. */
class LimitWordsTest {

    @Test
    void aSiteIsItsHostWithoutWwwCaseOrAFinalDot() {
        assertThat(RateLimits.site(URI.create("https://example.com/a?b=c"))).isEqualTo("example.com");
        assertThat(RateLimits.site(URI.create("https://WWW.Example.COM./"))).isEqualTo("example.com");
        assertThat(RateLimits.site(URI.create("http://www.example.com:80/"))).isEqualTo("example.com");
        assertThat(RateLimits.site(URI.create("https://blog.example.com/"))).isEqualTo("blog.example.com");
        assertThat(RateLimits.site(URI.create("https://wwwexample.com/"))).isEqualTo("wwwexample.com");
    }

    @Test
    void aWaitIsInSecondsThenMinutesThenHours() {
        assertThat(ApiErrors.waitWords(1)).isEqualTo("1 second");
        assertThat(ApiErrors.waitWords(60)).isEqualTo("60 seconds");
        assertThat(ApiErrors.waitWords(90)).isEqualTo("90 seconds");
        assertThat(ApiErrors.waitWords(91)).isEqualTo("2 minutes");
        assertThat(ApiErrors.waitWords(5400)).isEqualTo("90 minutes");
        assertThat(ApiErrors.waitWords(5401)).isEqualTo("2 hours");
        assertThat(ApiErrors.waitWords(86400)).isEqualTo("24 hours");
    }
}
