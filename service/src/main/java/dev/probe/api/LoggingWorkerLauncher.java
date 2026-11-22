package dev.probe.api;

import dev.probe.jobs.WorkerLauncher;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * The launcher when the API runs on its own: it starts nothing, and says how to run a worker.
 * In production (profile prod) {@link CloudRunJobLauncher} starts the Cloud Run Job instead, and
 * in profile local the in-process launcher drains the queue.
 */
@Component
@Profile("api & !local & !prod")
class LoggingWorkerLauncher implements WorkerLauncher {

    private static final Logger log = LoggerFactory.getLogger(LoggingWorkerLauncher.class);

    @Override
    public void launch() {
        log.info("Audit queued. Run a worker to scan it: java -jar probe-service.jar --spring.profiles.active=worker");
    }
}
