package dev.probe.browser;

import com.microsoft.playwright.Page;
import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.util.Map;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

/**
 * Brings a loaded page to rest before it is measured: scrolls through it so scroll-triggered
 * reveals run, scrolls back to the top, waits for CSS animations and transitions to finish and
 * pauses the endless ones. The steps are in {@code settle.js}, next to this class.
 *
 * <p>Without this, a page that fades its sections in as you scroll looks transparent below the
 * first screen, and text that is still fading in is measured part-way.
 */
@Component
public class PageSettler {

    /** Screens scrolled at most, so a page that keeps loading more content still ends. */
    static final int MAX_STEPS = 30;
    /** How long to wait at each screen for the page's scroll handlers to react. */
    static final Duration STEP_PAUSE = Duration.ofMillis(150);
    /** How long to wait for running animations and transitions to finish. */
    static final Duration ANIMATION_BUDGET = Duration.ofSeconds(5);

    private static final String SETTLE = readScript("settle.js");

    private final int maxSteps;
    private final Duration animationBudget;

    @Autowired
    public PageSettler() {
        this(MAX_STEPS, ANIMATION_BUDGET);
    }

    /** For tests: a shorter budget keeps a test of the deadline quick. */
    PageSettler(int maxSteps, Duration animationBudget) {
        this.maxSteps = maxSteps;
        this.animationBudget = animationBudget;
    }

    public Settled settle(Page page) {
        // Playwright can pass an Integer into the page but not a Long, so the times go in as ints.
        Object result = page.evaluate(SETTLE, Map.of(
                "maxSteps", maxSteps,
                "stepPauseMs", Math.toIntExact(STEP_PAUSE.toMillis()),
                "animationBudgetMs", Math.toIntExact(animationBudget.toMillis())));
        // evaluate hands back the script's object as a Map. Numbers arrive as Integer or Double,
        // so Number covers both.
        Map<?, ?> settled = (Map<?, ?>) result;
        return new Settled(
                ((Number) settled.get("scrollSteps")).intValue(),
                (Boolean) settled.get("reachedBottom"),
                ((Number) settled.get("animationsStillRunning")).intValue(),
                ((Number) settled.get("endlessAnimationsPaused")).intValue());
    }

    /** A script that sits next to this package's classes, in src/main/resources/dev/probe/browser/. */
    static String readScript(String name) {
        try (InputStream in = PageSettler.class.getResourceAsStream(name)) {
            if (in == null) {
                throw new IllegalStateException(name + " is missing from the classpath");
            }
            return new String(in.readAllBytes(), StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /**
     * What settling the page did. The report states it, so results can be reproduced.
     *
     * @param scrollSteps screens scrolled down before returning to the top
     * @param reachedBottom false when the step limit stopped the scroll first, so reveals
     *     further down may not have run
     * @param animationsStillRunning animations and transitions with an end that had not
     *     finished when the wait ran out; text they move or fade may be measured part-way
     * @param endlessAnimationsPaused animations that never end, paused where they were
     */
    public record Settled(
            int scrollSteps, boolean reachedBottom, int animationsStillRunning, int endlessAnimationsPaused) {

        /** The wait in words, following "after the", for the report's {@code waitedFor}. */
        public String waitedFor() {
            String scroll = reachedBottom
                    ? "a scroll to the bottom and back"
                    : "a scroll through the first " + scrollSteps + " screens and back";
            String paused = endlessAnimationsPaused == 0
                    ? ""
                    : ", with " + endlessAnimationsPaused + " endless "
                            + (endlessAnimationsPaused == 1 ? "animation" : "animations") + " paused";
            return PageLoader.WAITED_FOR + ", " + scroll + ", and animations finishing" + paused;
        }
    }
}
