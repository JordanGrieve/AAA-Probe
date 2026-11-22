package dev.probe.browser;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.Test;

class WatchdogTest {

    @Test
    void firesWhenNotClosedInTime() throws InterruptedException {
        // A CountDownLatch is a one-shot signal between threads: await() waits for countDown().
        CountDownLatch fired = new CountDownLatch(1);

        try (Watchdog _ = new Watchdog(Duration.ofMillis(50), fired::countDown)) {
            assertThat(fired.await(5, TimeUnit.SECONDS)).as("expiry ran").isTrue();
        }
    }

    @Test
    void closingInTimeCancelsTheExpiry() throws InterruptedException {
        CountDownLatch fired = new CountDownLatch(1);

        Watchdog watchdog = new Watchdog(Duration.ofMillis(200), fired::countDown);
        watchdog.close();

        assertThat(fired.await(600, TimeUnit.MILLISECONDS)).as("expiry ran").isFalse();
        assertThat(watchdog.expired()).isFalse();
    }

    /** The expiry action can already see the flag, so anything it unblocks sees it too. */
    @Test
    void saysItExpiredBeforeTheExpiryActionRuns() throws InterruptedException {
        CountDownLatch fired = new CountDownLatch(1);
        boolean[] seenDuringExpiry = new boolean[1];
        Watchdog[] holder = new Watchdog[1];

        holder[0] = new Watchdog(Duration.ofMillis(50), () -> {
            seenDuringExpiry[0] = holder[0].expired();
            fired.countDown();
        });

        assertThat(fired.await(5, TimeUnit.SECONDS)).as("expiry ran").isTrue();
        assertThat(seenDuringExpiry[0]).isTrue();
        assertThat(holder[0].expired()).isTrue();
        holder[0].close();
    }
}
