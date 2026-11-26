package dev.probe.browser;

import static org.assertj.core.api.Assertions.assertThat;

import java.net.URI;
import java.time.Duration;
import org.junit.jupiter.api.Test;

/** Telling a site's bot check apart from the site's page, in Chromium. */
class BotCheckPageTest {

    private static URI page(String name) throws Exception {
        return BotCheckPageTest.class.getResource("/pages/" + name).toURI();
    }

    private final BotCheckPage checks = new BotCheckPage(Duration.ofSeconds(3));

    @Test
    void cloudflaresChallengeIsABotCheck() throws Exception {
        new PageLoader().withPage(page("bot-check-cloudflare.html"), p -> {
            assertThat(BotCheckPage.shown(p)).contains("Cloudflare");
            return null;
        });
    }

    @Test
    void vercelsCheckpointIsABotCheck() throws Exception {
        new PageLoader().withPage(page("bot-check-vercel.html"), p -> {
            assertThat(BotCheckPage.shown(p)).contains("Vercel");
            return null;
        });
    }

    @Test
    void anOrdinaryPageIsNot() throws Exception {
        new PageLoader().withPage(page("titled.html"), p -> {
            assertThat(BotCheckPage.shown(p)).isEmpty();
            return null;
        });
    }

    @Test
    void theChallengesTitleAloneIsNotEnough() throws Exception {
        new PageLoader().withPage(page("just-a-moment.html"), p -> {
            assertThat(BotCheckPage.shown(p)).isEmpty();
            return null;
        });
    }

    @Test
    void aCheckThatStaysIsReportedOnceThePatienceRunsOut() throws Exception {
        new PageLoader().withPage(page("bot-check-cloudflare.html"), p -> {
            long start = System.nanoTime();

            assertThat(checks.waitOut(p)).contains("Cloudflare");

            assertThat(Duration.ofNanos(System.nanoTime() - start)).isGreaterThanOrEqualTo(Duration.ofSeconds(3));
            return null;
        });
    }

    @Test
    void aCheckThatLetsTheBrowserThroughIsWaitedOut() throws Exception {
        new PageLoader().withPage(page("bot-check-passes.html"), p -> {
            assertThat(checks.waitOut(p)).isEmpty();

            assertThat(p.title()).isEqualTo("Probe test page");
            return null;
        });
    }
}
