-- One row per audit: the request, its place in the queue, and its result.
-- HANDOFF §6, adapted to the API contract in FRONTEND-PLAN.md §5. Flyway runs each V<n>__*.sql
-- file once, in order, and records it in flyway_schema_history; never edit a file that has run.
CREATE TABLE audits (
    id              uuid        PRIMARY KEY,
    -- The URL in its normal form (UrlGuard.normalise). Also the cache key.
    url             text        NOT NULL,
    status          text        NOT NULL
                    CHECK (status IN ('queued', 'running', 'done', 'failed')),
    -- Where a running audit has got to; null when it is not running.
    stage           text
                    CHECK (stage IN ('starting-browser', 'loading-page', 'measuring')),
    -- The report (schema/report.schema.json), once done.
    report          jsonb,
    -- The evidence screenshot (JPEG), once done. Object storage later.
    screenshot      bytea,
    failure_code    text
                    CHECK (failure_code IN ('blocked-address', 'load-failed', 'timeout', 'internal')),
    failure_message text,
    -- How many times a worker has claimed it. A claim whose lease runs out is retried until
    -- probe.worker.max-attempts, then the audit fails (the dead-letter state).
    attempt_count   integer     NOT NULL DEFAULT 0,
    -- Set by each claim. Only the worker holding this token may update the row, so a worker
    -- whose lease ran out cannot overwrite the result of the one that took over.
    lease_token     uuid,
    lease_until     timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    started_at      timestamptz,
    finished_at     timestamptz,
    CHECK ((status = 'failed') = (failure_code IS NOT NULL)),
    CHECK ((status = 'running') = (lease_token IS NOT NULL))
);

-- The queue: the oldest audit that is waiting, or running with an expired lease.
CREATE INDEX audits_queue ON audits (created_at) WHERE status IN ('queued', 'running');

-- The cache: the newest audit of a URL.
CREATE INDEX audits_by_url ON audits (url, created_at DESC);
