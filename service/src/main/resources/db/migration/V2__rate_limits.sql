-- The per-client rate limit on POST /v1/audits (S2). In the database rather than in memory, so
-- that every API instance counts against the same numbers: Cloud Run starts as many as it needs.
-- One row per client per fixed window; RateLimits adds one to it per counted request and deletes
-- rows whose window has long ended.
CREATE TABLE rate_limits (
    -- Who is counted: an IPv4 address, or an IPv6 /64 network (ClientAddress.key).
    client       text        NOT NULL,
    -- The start of the window, a multiple of probe.api.rate-limit.window since 1970.
    window_start timestamptz NOT NULL,
    count        integer     NOT NULL,
    PRIMARY KEY (client, window_start)
);

-- The clean-up deletes by window.
CREATE INDEX rate_limits_by_window ON rate_limits (window_start);
