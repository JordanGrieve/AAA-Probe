package dev.probe.jobs;

/**
 * Called by the API after it queues an audit, so something starts working through the queue.
 *
 * <p>HANDOFF §5: in production the API starts a worker (a Cloud Run Job) that drains the queue
 * and exits; nothing polls, so the database can pause when idle. That launcher comes with the
 * deploy (S3). Until then there are two: one that only logs, for when workers are started by
 * hand, and one that drains in the same process, for local development (profile local).
 */
public interface WorkerLauncher {

    /** Make sure a worker will look at the queue soon. Must return quickly. */
    void launch();
}
