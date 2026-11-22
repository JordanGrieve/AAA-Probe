# Probe service

The Java engine. One jar, four ways to run it, chosen by Spring profile:

| Profile | What runs | Exits |
|---|---|---|
| none | The CLI: `probe <url>`, `probe summary` (the GitHub Action uses this) | when done |
| `api` | The HTTP API on port 8080 (or `$PORT`). Queues audits; never starts a browser | no |
| `worker` | Drains the audit queue, one audit at a time, then exits. Never waits for new work | when the queue is empty |
| `local` | `api` and `worker` in one process: each submit drains the queue on a background thread. For development | no |

The API contract is in `FRONTEND-PLAN.md` §5. Not deployed, and must not be given a public URL
until S2 (address checks on every browser request, rate limit, concurrency cap) and the egress
proxy (S3) are in place.

## Run the scanner locally

Commands are for Git Bash from `service/`. You need JDK 25, Chromium for Playwright (see the
project-structure skill), and Docker.

1. Start Postgres (once; `docker start probe-db` after a reboot):

   ```bash
   docker run --name probe-db -d -p 5432:5432 \
     -e POSTGRES_USER=probe -e POSTGRES_PASSWORD=probe -e POSTGRES_DB=probe postgres:17-alpine
   ```

   Flyway creates the table on first start. Another database: set `PROBE_DB_URL`
   (`jdbc:postgresql://host:5432/name`), `PROBE_DB_USER` and `PROBE_DB_PASSWORD`.

2. Build and start API and worker together:

   ```bash
   ./mvnw -B -q package -DskipTests
   java -jar target/probe-service-0.2.0.jar --spring.profiles.active=local
   ```

3. Scan a page:

   ```bash
   curl -s -X POST localhost:8080/v1/audits -H 'Content-Type: application/json' -d '{"url": "https://example.com/"}'
   # {"id":"…","status":"queued"}
   curl -s localhost:8080/v1/audits/<id>              # poll until "status" is "done" or "failed"
   curl -s localhost:8080/v1/audits/<id>/screenshot -o shot.jpg
   ```

   The viewer at `http://localhost:3000` may call the API from the browser (CORS,
   `probe.api.allowed-origins`).

To run them as separate processes, as in production: `--spring.profiles.active=api` in one
terminal, and `--spring.profiles.active=worker` whenever there is work (it drains and exits).

The scanner refuses `localhost` and other private addresses, so it can't scan a site running
on your own machine. Use the CLI for that.

## How it works

- `api` (`dev.probe.api`): validates the URL with `guard.UrlGuard`, answers from the
  10-minute cache (`probe.api.cache-window`) or inserts a queued row, and calls a
  `jobs.WorkerLauncher`. It never imports Playwright or the engine.
- `jobs.AuditJobs`: all the SQL. The queue claims with `SELECT … FOR UPDATE SKIP LOCKED`, so
  workers never share an audit, and leases it for `probe.worker.lease` (5 minutes). A worker
  that dies loses its audit when the lease runs out; another worker retries it. After
  `probe.worker.max-attempts` (3) claims it fails as `internal` (the dead letter).
- `worker.AuditWorker`: claims, checks the URL again, runs `PageAudit` with a screenshot under
  a hard deadline (`probe.timeout`, 120s), records the stage as it goes, and stores the report
  (`jsonb`) and screenshot (`bytea`). At the deadline it kills that audit's browser and the
  audit fails as `timeout`. A page that fails to load fails as `load-failed`; neither is retried.
- The table is `src/main/resources/db/migration/V1__audits.sql`.

## Not done yet (S2 and later)

- **Rate limit:** `api.RateLimiter` is a stub that allows everything; the 429 answer is wired.
- **Concurrency cap** on browsers, and checking every browser request and redirect.
- **DNS rebinding:** the address is checked before the browser starts, but Chromium resolves
  the name again itself. Closed by the egress proxy (S3).
- **Launching workers** in production (a Cloud Run Job), health endpoints, retention of old audits.
