package dev.probe.worker;

import dev.probe.jobs.WorkerLauncher;
import jakarta.annotation.PreDestroy;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Local development only (profile local, which turns on api and worker together): each submit
 * drains the queue on one background thread of this same process, so a single command runs
 * the whole scanner. One thread means one browser at a time, as one worker would.
 *
 * <p>Production uses a separate worker process instead (HANDOFF §5), started by a launcher
 * that comes with the deploy (S3).
 */
@Component
@Profile("local")
class InProcessWorkerLauncher implements WorkerLauncher {

    private static final Logger log = LoggerFactory.getLogger(InProcessWorkerLauncher.class);

    private final AuditWorker worker;
    /** A queue of tasks run one at a time on one thread. */
    private final ExecutorService thread = Executors.newSingleThreadExecutor(Thread.ofPlatform().name("probe-local-worker").factory());

    InProcessWorkerLauncher(AuditWorker worker) {
        this.worker = worker;
    }

    @Override
    public void launch() {
        // A drain that finds the queue already empty returns at once, so extra calls are cheap.
        thread.execute(() -> {
            try {
                worker.drain();
            } catch (RuntimeException e) {
                // Logged, because an executor's task otherwise fails without a word. Each audit
                // handles its own failure, so this is the queue's (the database gone). Nothing is
                // lost: a claimed audit's lease runs out and the next submit's drain retries it.
                log.error("Local worker failed", e);
            }
        });
    }

    /** Called by Spring when the application shuts down. */
    @PreDestroy
    void stop() {
        thread.shutdownNow();
    }
}
