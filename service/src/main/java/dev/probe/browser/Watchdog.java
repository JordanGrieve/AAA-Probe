package dev.probe.browser;

import java.time.Duration;

/**
 * Runs {@code onExpiry} if it is not closed within {@code limit}.
 *
 * <p>A page can block its own main thread forever, and Playwright's {@code page.evaluate} has
 * no timeout, so an audit can hang with nothing in our code able to interrupt it. Playwright
 * objects must only be used from the thread that created them, so the watchdog cannot close
 * the browser itself. The CLI's expiry action ends the whole process instead, which also ends
 * the Playwright driver and its browser; the hosted worker's kills only its own driver and
 * browser processes ({@link PageLoader#withPage(java.net.URI, Duration, RequestGate,
 * java.util.function.Consumer, java.util.function.Function)}), so it can go on to the next audit.
 *
 * <p>{@link AutoCloseable} lets it be used in try-with-resources: leaving the block in time
 * closes it, which cancels the expiry.
 */
public final class Watchdog implements AutoCloseable {

    private final Thread thread;
    /**
     * Set before the expiry action starts. {@code volatile} makes a write by the watchdog
     * thread visible to the main thread at once; without it the main thread may never see it.
     */
    private volatile boolean expired;

    public Watchdog(Duration limit, Runnable onExpiry) {
        // A daemon thread never keeps the JVM alive on its own.
        thread = Thread.ofPlatform().daemon().name("probe-watchdog").start(() -> {
            try {
                Thread.sleep(limit);
            } catch (InterruptedException finishedInTime) {
                // close() interrupts the sleep when the work finished in time: nothing to stop.
                return;
            }
            expired = true;
            onExpiry.run();
        });
    }

    /**
     * Whether the limit passed. The expiry action kills the browser, so the guarded work then
     * fails; this tells the caller that failure is the deadline, not the page.
     */
    public boolean expired() {
        return expired;
    }

    /** Cancels the expiry. Safe to call more than once. */
    @Override
    public void close() {
        thread.interrupt();
    }
}
