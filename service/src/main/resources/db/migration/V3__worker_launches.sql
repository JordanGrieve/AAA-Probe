-- Workers the API has asked Cloud Run to start (S3) that have not started yet. The launcher reads
-- it so that a burst of submissions starts a few workers, not one per submission: see
-- jobs.WorkerLaunches. A worker deletes one row when it starts; a row whose worker never
-- started is ignored (and deleted) after probe.launcher.start-grace.
CREATE TABLE worker_launches (
    id          uuid        PRIMARY KEY,
    launched_at timestamptz NOT NULL DEFAULT now()
);
