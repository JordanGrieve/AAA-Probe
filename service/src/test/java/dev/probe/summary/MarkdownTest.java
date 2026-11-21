package dev.probe.summary;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

class MarkdownTest {

    /** Page text is written by whoever made the page. It must not become a link, image or tag. */
    @Test
    void pageTextCannotAddLinksImagesOrHtml() {
        assertThat(Markdown.text("[win](https://evil.example)")).isEqualTo("\\[win\\]\\(https://evil.example\\)");
        assertThat(Markdown.text("![x](y)")).isEqualTo("\\!\\[x\\]\\(y\\)");
        assertThat(Markdown.text("<img src=x onerror=alert(1)>")).isEqualTo("&lt;img src=x onerror=alert\\(1\\)&gt;");
        assertThat(Markdown.text("**bold** _it_ `code` &amp;")).isEqualTo("\\*\\*bold\\*\\* \\_it\\_ \\`code\\` &amp;amp;");
    }

    @Test
    void pageTextCannotBreakTheTable() {
        assertThat(Markdown.text("a | b\nc")).isEqualTo("a \\| b c");
    }

    @Test
    void longTextIsCut() {
        String text = Markdown.text("x".repeat(200));
        assertThat(text).hasSize(Markdown.MAX_TEXT_CHARS + 1).endsWith("…");
    }

    @Test
    void urlsAreEscapedButNeverCut() {
        String url = "https://example.com/" + "a".repeat(200) + "?q=[1]";
        assertThat(Markdown.escape(url)).isEqualTo("https://example.com/" + "a".repeat(200) + "?q=\\[1\\]");
    }

    @Test
    void codeSpansEscapeTheTableSeparatorAndSurviveBackticks() {
        assertThat(Markdown.code("a[href|=x]")).isEqualTo("`a[href\\|=x]`");
        assertThat(Markdown.code("p`q")).isEqualTo("`` p`q ``");
    }

    /** Display must never round up: 4.4999 does not meet 4.5, so it must not show as 4.50. */
    @ParameterizedTest(name = "{0} shows as {1}")
    @CsvSource({
        "4.4999, 4.49:1",
        "4.5,    4.50:1",
        "6.999,  6.99:1",
        "21,     21.00:1",
        "4.478,  4.47:1",
    })
    void ratiosAreCutNotRounded(double ratio, String shown) {
        assertThat(Markdown.ratio(ratio)).isEqualTo(shown);
    }

    @ParameterizedTest(name = "{0} is written {1}")
    @CsvSource({"4.5, 4.5:1", "7, 7:1", "3.0, 3:1"})
    void requiredRatiosAreWrittenAsWcagWritesThem(double required, String shown) {
        assertThat(Markdown.required(required)).isEqualTo(shown);
    }
}
