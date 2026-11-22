package dev.probe.worker;

import dev.probe.jobs.WorkerLaunches;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.CommandLineRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * The worker as its own process ({@code --spring.profiles.active=worker}): drains the queue
 * once at startup, then {@code ProbeApplication.main} exits. In production this is the Cloud
 * Run Job the API starts after queueing an audit (S3).
 *
 * <p>Not when the API runs in the same process (profile local): there the API's
 * {@link InProcessWorkerLauncher} drains after each submit instead.
 */
@Component
@Profile("worker & !api")
class WorkerRunner implements CommandLineRunner {

    private static final Logger log = LoggerFactory.getLogger(WorkerRunner.class);

    private final AuditWorker worker;
    private final WorkerLaunches launches;

    WorkerRunner(AuditWorker worker, WorkerLaunches launches) {
        this.worker = worker;
        this.launches = launches;
    }

    /**
     * Drains with as many threads as the process may run browsers ({@code probe.worker.max-browsers}),
     * and returns when every one of them has found nothing more to claim.
     */
    @Override
    public void run(String... args) throws Exception {
        // This worker is no longer one the API is waiting for: from now on, new submissions may
        // start another if the queue needs it (WorkerLaunches).
        launches.started();
        int threads = worker.maxBrowsers();
        int count = 0;
        // try-with-resources on an ExecutorService waits for its tasks to finish when it closes.
        try (ExecutorService pool = Executors.newFixedThreadPool(threads, Thread.ofPlatform().name("probe-worker-", 1).factory())) {
            List<Future<Integer>> drains = new ArrayList<>();
            for (int i = 0; i < threads; i++) {
                drains.add(pool.submit(worker::drain));
            }
            for (Future<Integer> drain : drains) {
                count += drain.get();
            }
        }
        log.info("Queue empty after {} audit(s); exiting", count);
    }
}
