package dev.probe.browser;

import static org.assertj.core.api.Assertions.assertThat;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import dev.probe.browser.PageSettler.Settled;
import java.net.URI;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.Test;

/** Settling real pages in Chromium: scroll reveals, endless pages and slow or endless animations. */
class PageSettlerTest {

    private static URI page(String name) throws Exception {
        return PageSettlerTest.class.getResource("/pages/" + name).toURI();
    }

    @Test
    void revealsEverySectionAndLeavesThePageAtTheTop() throws Exception {
        new PageLoader().withPage(page("reveal.html"), p -> {
            Settled settled = new PageSettler().settle(p);

            assertThat(settled.reachedBottom()).isTrue();
            assertThat(settled.scrollSteps()).as("three 900px sections need several 720px screens").isGreaterThanOrEqualTo(3);
            assertThat(settled.animationsStillRunning()).isZero();
            assertThat(p.evaluate("[...document.querySelectorAll('main > section')]"
                    + ".map(s => getComputedStyle(s).opacity)"))
                    .as("every section has finished fading in")
                    .isEqualTo(List.of("1", "1", "1"));
            assertThat(p.evaluate("window.scrollY")).isEqualTo(0);
            return null;
        });
    }

    @Test
    void pausesAnimationsThatNeverEnd() throws Exception {
        new PageLoader().withPage(page("reveal.html"), p -> {
            Settled settled = new PageSettler().settle(p);

            assertThat(settled.endlessAnimationsPaused()).isEqualTo(1);
            assertThat(p.evaluate("document.querySelector('.spinner').getAnimations()[0].playState"))
                    .isEqualTo("paused");
            return null;
        });
    }

    @Test
    void stopsScrollingAPageThatKeepsGrowing() throws Exception {
        // Preemptive: if the step limit broke, this page would scroll for ever.
        assertTimeoutPreemptively(Duration.ofSeconds(60), () -> new PageLoader().withPage(page("endless-scroll.html"), p -> {
            Settled settled = new PageSettler(5, PageSettler.ANIMATION_BUDGET).settle(p);

            assertThat(settled.reachedBottom()).isFalse();
            assertThat(settled.scrollSteps()).isEqualTo(5);
            assertThat(settled.waitedFor()).contains("a scroll through the first 5 screens and back");
            return null;
        }));
    }

    @Test
    void countsAnimationsStillRunningWhenTheWaitRunsOut() throws Exception {
        new PageLoader().withPage(page("slow-animation.html"), p -> {
            Settled settled = new PageSettler(PageSettler.MAX_STEPS, Duration.ofMillis(300)).settle(p);

            assertThat(settled.animationsStillRunning()).isEqualTo(1);
            assertThat(settled.endlessAnimationsPaused()).isZero();
            return null;
        });
    }

    @Test
    void describesTheWaitForTheReport() {
        assertThat(new Settled(4, true, 0, 0).waitedFor())
                .isEqualTo("load event, a scroll to the bottom and back, and animations finishing");
        assertThat(new Settled(4, true, 0, 2).waitedFor())
                .isEqualTo("load event, a scroll to the bottom and back, and animations finishing, with 2 endless animations paused");
    }
}
