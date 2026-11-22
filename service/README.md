# Probe service

The Java engine. One jar, four ways to run it, chosen by Spring profile:

| Profile | What runs | Exits |
|---|---|---|
| none | The CLI: `probe <url>`, `probe summary` (the GitHub Action uses this) | when done |
| `api` | The HTTP API on port 8080 (or `$PORT`). Queues audits; never starts a browser | no |
| `worker` | Drains the audit queue, one audit at a time, then exits. Never waits for new work | when the queue is empty |
| `local` | `api` and `worker` in one process: each submit drains the queue on a background thread. For development | no |

The API contract is in `FRONTEND-PLAN.md` §5. Not deployed, and must not be given a public URL
until the egress proxy and the rest of "What S3 must add" below are in place.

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

- `api` (`dev.probe.api`): checks the URL's shape, answers from the 10-minute cache
  (`probe.api.cache-window`), counts the submission against the client's rate limit, refuses it
  if the queue is full, checks the URL fully with `guard.UrlGuard` (DNS) and inserts a queued
  row, then calls a `jobs.WorkerLauncher`. It never imports Playwright or the engine.
- `jobs.AuditJobs`: all the SQL on `audits`. The queue claims with `SELECT … FOR UPDATE SKIP
  LOCKED`, so workers never share an audit, and leases it for `probe.worker.lease` (5 minutes).
  A worker that dies loses its audit when the lease runs out; another worker retries it. After
  `probe.worker.max-attempts` (3) claims it fails as `internal` (the dead letter).
  `jobs.RateLimits` is the rate limit's SQL.
- `worker.AuditWorker`: claims, checks the URL again, runs `PageAudit` with a screenshot under
  a hard deadline (`probe.timeout`, 120s), records the stage as it goes, and stores the report
  (`jsonb`) and screenshot (`bytea`). At the deadline it kills that audit's browser and the
  audit fails as `timeout`. A page that fails to load fails as `load-failed`; a page that is
  (or redirects to) a blocked address fails as `blocked-address`. None of these is retried.
- The tables are in `src/main/resources/db/migration/` (`V1__audits.sql`, `V2__rate_limits.sql`).

## Security and abuse limits (S2)

HANDOFF §9 and FRONTEND-PLAN §5. Each item has a test that was seen to fail with the defence
removed.

**Addresses** (`guard.UrlGuard`, `UrlGuardTest`). The resolved address is checked, every
address a name has, never the name. Refused: loopback, private (RFC 1918) and unique-local,
carrier-grade NAT (100.64/10), link-local including 169.254.169.254 and fe80::/10, unspecified,
broadcast, multicast, and the reserved, benchmarking and documentation ranges; IPv4 carried in
IPv6 is unwrapped and checked (`::ffff:a.b.c.d`, `::a.b.c.d`, NAT64 `64:ff9b::/96` and the
local-use `64:ff9b:1::/48`, SIIT, 6to4, Teredo). Refused before any lookup: `localhost` and
`*.localhost` (Chromium answers those itself), user info (`http://example.com@10.0.0.1/`), IPv6
zones, and any address not written as four plain decimal numbers (`2130706433`, `0177.0.0.1`,
`0x7f.1`, `127.1`), because Chromium and Java read those differently. Only http(s) on 80 or 443.

**Every request the browser makes** (`browser.RequestFilter`, `BrowserRequestsTest`). Chromium's
request routing sees only the first request of a redirect chain, not the hops (there is a test
that shows it). So every http(s) request is fetched by the Playwright driver with redirects off,
each redirect hop is checked before it is followed, and the browser is handed the answer. A
redirect of the page itself is followed by navigating again, so the page keeps its real URL;
subresource and frame redirects are followed inside the fetch, so such a resource sees its first
URL as its own. After each fetch the address the driver really connected to is checked too, so
an answer from a private address never reaches the page. Also:
- WebSockets go through `routeWebSocket` and the same check;
- service workers are blocked; dedicated workers' fetches are routed and checked;
- WebRTC may send no UDP (`--force-webrtc-ip-handling-policy=disable_non_proxied_udp`);
- downloads are refused, dialogs (alert, confirm, prompt) dismissed, popups closed;
- at most 10 redirects for the page and for each request; an answer over 25 MB, or answers
  adding up to over 100 MB, are refused (judged by `Content-Length`, so a streamed answer
  without one is not counted);
- a refused page fails the audit as `blocked-address` (or `load-failed` when the reason is not
  an address, such as a port); a refused subresource just fails in the page, and the refusals
  are logged (the report is unchanged).

The tests run on 127.0.0.1, which the real guard refuses. Their seam is `PageServerGuard`, a
subclass in the test sources that lets exactly the test page server through. It is not in the
jar and nothing reads a setting to choose it; the production guard has no allow-list.

**Rate limit** (`api.RateLimiter`, `jobs.RateLimits`, `RateLimitTest`). Per client, 10 counted
submissions per 10-minute window (`probe.api.rate-limit.max`, `.window`), in Postgres so it holds
across API instances, then 429 with `Retry-After`. A cached answer is not counted; nor is a URL
refused before any DNS lookup (a typo). Fixed windows: a client can fit up to twice the limit
across a window boundary.

**Who the client is** (`api.ClientAddress`). `probe.api.trusted-proxy-hops` says how many
entries at the end of `X-Forwarded-For` our own proxies added; the client is the leftmost of
those, and anything before it (which the client wrote) is ignored. 0, the default, ignores the
header and uses the connection's address: never fooled, but behind Cloud Run every visitor
shares one limit. Cloud Run on its own appends one entry: set 1. Never set it higher than the
proxies really there, or clients can choose their own address. IPv6 is counted per /64.

**Browsers and the queue** (`AuditQueueTest`). At most `probe.worker.max-running` (4) audits
run across all workers: claims take turns under a Postgres advisory lock and stop at the cap.
Each worker process runs at most `probe.worker.max-browsers` (1) at once. With
`probe.api.max-queued` (50) audits waiting, new submissions get 429 ("Probe is busy") with
`Retry-After: 60`; the contract's 429 is reused so the viewer needs no change.

**Hard timeout** (`ScanLimitsTest`, `PageLoaderTest`, `AuditQueueTest`). At `probe.timeout`
the worker kills that audit's driver and Chromium: tested for a page that never finishes
arriving, a script that loops before the load event, and one that loops after it.

**Not done, and why:**
- DNS rebinding is only half closed: the connected address is checked after the request was
  sent, so a rebound name still gets one request through (with no answer back).
- A WebSocket opened inside a dedicated worker is seen neither by `routeWebSocket` nor by
  routing. Today Chromium's own Local Network Access check refuses it (a page handed over by
  the interception counts as public); `BrowserRequestsTest` checks that it does.
- `<link rel=preconnect>` opens a TCP connection without a request, and WebTransport is not
  intercepted.
- Size limits trust `Content-Length`; the driver buffers each answer whole before it is checked.
- The driver's TLS (Node's) has no AIA fetching, unlike Chromium's, so a site that sends an
  incomplete certificate chain may fail to load as `load-failed`.

## What S3 must add

- **An egress proxy** that every outbound connection from the worker must go through, such as
  Stripe's Smokescreen, configured to refuse the same ranges as `UrlGuard` and to check the
  address at connect time (that is what closes DNS rebinding). Point both at it: Chromium with
  `--proxy-server=…` (and an empty `--proxy-bypass-list`, so loopback goes through it too) and
  the Playwright driver's fetches with the context's `proxy` option. Then lock the network so
  nothing else can leave: Cloud Run's VPC egress set to all traffic, and a firewall that allows
  the worker out only to the proxy (and Postgres). That also closes the worker-WebSocket,
  preconnect, WebTransport and UDP gaps above.
- **A non-root user** in the container (the Playwright image runs as root, which turns the
  Chromium sandbox off; HANDOFF §9), with Chromium's sandbox on, and **a seccomp profile**
  (Chromium's own, or Docker's default plus what Chromium needs; check that the sandbox works
  on Cloud Run, HANDOFF §15).
- **`probe.api.trusted-proxy-hops=1`** for Cloud Run on its own (or 2 behind a load balancer):
  check by logging `X-Forwarded-For` once on the real deploy.
- **Launching workers** (a Cloud Run Job per submit), health endpoints, retention of old audits
  and old `rate_limits` rows beyond what the API's own clean-up does.
