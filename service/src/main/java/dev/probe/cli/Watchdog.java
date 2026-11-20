package dev.probe.cli;

import java.time.Duration;

/**
 * Runs {@code onExpiry} if it is not closed within {@code limit}.
 *
 * <p>A page can block its own main thread forever, and Playwright's {@code page.evaluate} has
 * no timeout, so an audit can hang with nothing in our code able to interrupt it. Playwright
 * objects must only be used from the thread that created them, so the watchdog cannot close
 * the browser itself; the CLI's expiry action ends the whole process instead, which also ends
 * the Playwright driver and its browser.
 *
 * <p>{@link AutoCloseable} lets it be used in try-with-resources: leaving the block in time
 * closes it, which cancels the expiry.
 */
final class Watchdog implements AutoCloseable {

    private final Thread thread;

    Watchdog(Duration limit, Runnable onExpiry) {
        // A daemon thread never keeps the JVM alive on its own.
        thread = Thread.ofPlatform().daemon().name("probe-watchdog").start(() -> {
            try {
                Thread.sleep(limit);
            } catch (InterruptedException finishedInTime) {
                return;
            }
            onExpiry.run();
        });
    }

    /** Cancels the expiry. Safe to call more than once. */
    @Override
    public void close() {
        thread.interrupt();
    }
}
