package dev.probe.api;

import dev.probe.jobs.WorkerLauncher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * The launcher when the API runs on its own: it starts nothing, and says how to run a worker.
 * S3 replaces it with one that starts the Cloud Run Job. In profile local the in-process
 * launcher is used instead.
 */
@Component
@Profile("api & !local")
class LoggingWorkerLauncher implements WorkerLauncher {

    private static final Logger log = LoggerFactory.getLogger(LoggingWorkerLauncher.class);

    @Override
    public void launch() {
        log.info("Audit queued. Run a worker to scan it: java -jar probe-service.jar --spring.profiles.active=worker");
    }
}
