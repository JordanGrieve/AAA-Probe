package dev.probe.cli;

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

        new Watchdog(Duration.ofMillis(200), fired::countDown).close();

        assertThat(fired.await(600, TimeUnit.MILLISECONDS)).as("expiry ran").isFalse();
    }
}
