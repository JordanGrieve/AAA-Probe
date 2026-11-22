package dev.probe.worker;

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

    WorkerRunner(AuditWorker worker) {
        this.worker = worker;
    }

    @Override
    public void run(String... args) {
        int count = worker.drain();
        log.info("Queue empty after {} audit(s); exiting", count);
    }
}
