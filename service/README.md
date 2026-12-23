# Probe service

The Java engine. One jar, four ways to run it, chosen by Spring profile:

| Profile | What runs | Exits |
|---|---|---|
| none | The CLI: `probe <url>`, `probe summary` (a folder of scanned pages; CI's self-audit uses it) | when done |
| `api` | The HTTP API on port 8080 (or `$PORT`). Queues audits; never starts a browser | no |
| `worker` | Drains the audit queue, one audit at a time, then exits. Never waits for new work | when the queue is empty |
| `local` | `api` and `worker` in one process: each submit drains the queue on a background thread. For development | no |

Added to `api` or `worker` in production: `prod` (Cloud Run and Neon, `application-prod.properties`).
The container (`Dockerfile` at the repository root, `deploy/container/entrypoint.sh`) chooses the
mode and the profile. The API contract is in `FRONTEND-PLAN.md` §5. How it is deployed, and the
local proof that the production image behaves: `deploy/README.md`.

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
   # {"id":"…","status":"queued","check":null}
   curl -s localhost:8080/v1/audits/<id>              # poll until "status" is "done" or "failed"
   curl -s localhost:8080/v1/audits/<id>/screenshot -o shot.jpg
   ```

   Or up to 5 pages of the site: the address, then others from its sitemap (or menu).

   ```bash
   curl -s -X POST localhost:8080/v1/audits -H 'Content-Type: application/json' -d '{"url": "https://example.com/", "pages": 5}'
   # {"id":"…","status":"queued","check":"<check>"}
   curl -s localhost:8080/v1/checks/<check>           # poll until "status" is "done"; each page's report is at /v1/audits/<id>
   ```

   The viewer at `http://localhost:3000` may call the API from the browser (CORS,
   `probe.api.allowed-origins`).

To run them as separate processes, as in production: `--spring.profiles.active=api` in one
terminal, and `--spring.profiles.active=worker` whenever there is work (it drains and exits).

The scanner refuses `localhost` and other private addresses, so it can't scan a site running
on your own machine. Use the CLI for that.

## How it works

- `api` (`dev.probe.api`): refuses a body over 8 KB (`RequestShield`), checks the URL's shape,
  answers from the hour's cache (`probe.api.cache-window`), counts the submission against the
  client's limits, asks Cloudflare about the bot check's token (`BotCheck`, when on), refuses
  it if the queue is full, checks the URL fully with `guard.UrlGuard` (DNS), counts it against
  the site's and everyone's daily limits, and inserts a queued row, then calls a
  `jobs.WorkerLauncher`. It never imports Playwright or the engine.
- `jobs.AuditJobs`: all the SQL on `audits`. The queue claims with `SELECT … FOR UPDATE SKIP
  LOCKED`, so workers never share an audit, and leases it for `probe.worker.lease` (5 minutes).
  A worker that dies loses its audit when the lease runs out; another worker retries it. After
  `probe.worker.max-attempts` (2) claims it fails as `internal` (the dead letter).
  `jobs.RateLimits` is the rate limit's SQL.
- `audit.PageAudit`: settles the page, then runs axe-core, the contrast probe, the keyboard walk
  and voice control checks, reads the page's structure (`audit.StructureAudit`,
  `probes/structure.js`: the headings and landmarks from Chromium's accessibility tree, with a
  skipped heading level, an empty heading, no level 1 heading or several, no main landmark and
  text outside every landmark left to a person, never failed), raises the alt text alerts
  (`audit.AltAudit`, `probes/alt.js`: alt text that looks like a file name or placeholder, is
  over 150 characters, repeats its link's text, caption or the text beside it, or is empty on a
  picture at least 150 by 150 pixels; each left to a person, never failed; no alt at all is
  axe-core's image-alt), takes the screenshot, and last the reflow check (`audit.ReflowAudit`,
  `probes/reflow.js`): the window narrowed to 320 CSS pixels (a 1280 pixel window at 400% zoom,
  WCAG 1.4.10), the outermost elements that then reach past its right edge listed (ordinary
  content failed; tables, code, maps, video and drawings for a person), and a second screenshot
  at that width beside the first (`screenshot-320.jpg`), stored in `reflow_screenshot` and served
  at `/v1/audits/{id}/screenshot-320`. Content that scrolls inside its own box, and anything
  fixed to the window, isn't counted; a page that hides what passes the edge is reported as
  cutting it off.
- `worker.AuditWorker`: claims, checks the URL again, runs `PageAudit` with a screenshot under
  a hard deadline (`probe.timeout`, 120s), records the stage as it goes, and stores the report
  (`jsonb`) and screenshot (`bytea`). At the deadline it kills that audit's browser and the
  audit fails as `timeout`. A page that fails to load fails as `load-failed`; a page that is
  (or redirects to) a blocked address fails as `blocked-address`, and so does a page that fails
  to load whose address, looked up again, is now blocked (DNS rebinding stopped by the egress
  proxy, whose refusal can reach the browser only as a failed load). A site that answers with its
  bot check (Cloudflare's "Just a moment...", Vercel's checkpoint and the like) instead of its
  page fails as `site-blocked`, once `browser.BotCheckPage` has waited 10 seconds for the check
  to let the browser through: a report on the check would describe the service's page as the
  site's. The scanner never tries to get past a check. None of these is retried.
- The tables are in `src/main/resources/db/migration/` (`V1__audits.sql`, `V2__rate_limits.sql` and on).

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

**Limits** (`api.RateLimiter`, `jobs.RateLimits`, `RateLimitTest`, `DailyLimitsTest`). In
Postgres so they hold across API instances; over one, 429 with `Retry-After` and which limit
(`"limit"`). A day is midnight to midnight UTC.

| Limit | Default | Property |
|---|---|---|
| per client (address) | 3 an hour, 10 a day | `probe.api.rate-limit.max`, `.window`, `.daily-max` |
| per site (host without `www.`) | 5 a day | `probe.api.site-limit.daily-max` |
| everyone together | 75 a day | `probe.api.daily-limit` |

A cached answer is not counted; nor is a URL refused before any DNS lookup (a typo). The site's
and everyone's counts are taken only for a URL that will really be scanned. Fixed windows: a
client can fit up to twice a limit across a window boundary. The tests raise the limits
(`src/test/resources/config/application.properties`), as every test scans one local site.

**Bot check** (`api.BotCheck`, `BotCheckTest`). With `probe.api.turnstile.secret` set
(`PROBE_TURNSTILE_SECRET`), a scan needs a Cloudflare Turnstile token, which the API sends with
the secret to Cloudflare's siteverify (`probe.api.turnstile.verify-url`). No token, a refused
one, or Cloudflare not answering in 5 seconds: 403 `bot-check-failed`. Empty (the default): off.
A cached answer needs no token. The test runs a stand-in for siteverify on a local port.

**Retention** (`worker.WorkerRunner`, `jobs.AuditJobs.deleteFinishedBefore`, `RetentionTest`).
Each time a worker has drained the queue, it deletes audits that finished (done or failed) more
than `probe.retention` (7 days) ago, with their reports and screenshots, so the database
doesn't grow for ever. Queued and running audits are never deleted. A deleted audit's permalink
answers 404, and the viewer says scans are kept for 7 days. Cloud Scheduler also starts a worker
twice a day (`deploy/gcp/16-daily-cleanup.sh`), so old audits go even when nobody scans, and a
worker that breaks while scanning still deletes them.

**Request shield** (`api.RequestShield`). A POST body over `probe.api.max-body` (8 KB) is
refused with 413 before it is read, and one of unknown length (chunked) with 411. Every answer
carries `X-Content-Type-Options: nosniff` and `Referrer-Policy: no-referrer`.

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

**Not done in S2, and why** (the first three are closed by S3's egress proxy, below):
- DNS rebinding was only half closed: the connected address is checked after the request was
  sent, so a rebound name still got one request through (with no answer back).
- A WebSocket opened inside a dedicated worker is seen neither by `routeWebSocket` nor by
  routing. Chromium's own Local Network Access check refuses it (a page handed over by the
  interception counts as public); `BrowserRequestsTest` checks that it does.
- `<link rel=preconnect>` opens a TCP connection without a request, and WebTransport is not
  intercepted.
- Size limits trust `Content-Length`; the driver buffers each answer whole before it is checked.
- The driver's TLS (Node's) has no AIA fetching, unlike Chromium's, so a site that sends an
  incomplete certificate chain may fail to load as `load-failed`.

## Production (S3)

All of it is in `deploy/README.md`; the parts in this code:

- **The egress proxy.** `probe.browser.proxy` (set by the container to Smokescreen on
  127.0.0.1:4750) makes `PageLoader` launch Chromium with it (no bypass list; Playwright then
  sends loopback through it too), and the driver's fetches use the same proxy. Smokescreen
  resolves the name and checks the address at connect time, so DNS rebinding, WebSockets from
  dedicated workers and preconnects are refused by the proxy itself. A page the proxy refuses
  (407 with `X-Smokescreen-Error`) fails as `blocked-address` (`RequestFilter`). With
  `probe.worker.require-proxy` (on in prod) the worker refuses to start without a proxy.
  `BrowserRequestsTest` covers the Java side; `deploy/local/prove.sh` the proxy itself.
- **Chromium's sandbox.** `probe.browser.sandbox` (on in prod) launches Chromium without
  `--no-sandbox`. The container runs as a normal user, and its entrypoint stops the worker with
  a clear message if the sandbox cannot start (user namespaces refused).
- **Starting workers.** `api.CloudRunJobLauncher` (profile prod) calls the Cloud Run Admin API's
  `jobs.run` with the service account's token from the metadata server.
  `jobs.WorkerLaunches` (table `worker_launches`, `V3`) decides first, under the claim lock: a
  new worker only while audits waiting outnumber workers still starting, and never past
  `probe.worker.max-running` counting running audits. A worker removes one "starting" row when
  it starts. A poll of an audit queued for over 30 seconds asks again, so a failed start heals.
  `CloudRunJobLauncherTest` runs it against a stand-in for Google.
- **Neon.** `jobs.ProdDatabase` reads `PROBE_DB_URL` (Neon's pooled JDBC URL), forces
  `sslmode=verify-full` with Java's trusted authorities, gives Flyway the direct endpoint (no
  `-pooler`: migrations hold a session lock, which the pooler does not support) and uses small
  Hikari pools with no idle connections. `ProdProfileTest` starts the API in profiles api and
  prod against a TLS Postgres.
- **The rest of prod:** `probe.api.trusted-proxy-hops=1`, Actuator's health endpoint, at
  `/actuator/health` and as `/livez` and `/readyz` (nothing else exposed), graceful shutdown.
  `/livez` and `/readyz` have no database check, so they never wake Neon; `/actuator/health`
  does run the database check.

What is still to do is under "Later work" in `deploy/README.md`.
