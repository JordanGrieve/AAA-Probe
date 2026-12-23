# Deploying the hosted scanner

How Probe's scanner goes live: the API and the worker on Google Cloud Run, the database on
Neon, the viewer on Vercel. Written for doing it by hand, one step at a time. Every script is
safe to run twice.

```
Visitor's browser ──► Vercel: the viewer (static site, web/)
        │  NEXT_PUBLIC_PROBE_API
        ▼
Cloud Run service "probe-api" (profile api)  ──── jobs.run ───►  Cloud Run job "probe-worker"
  public, scales to zero, never browses                           (profile worker) drains the
        │                                                         queue, then exits
        ▼                                                              │        │
Neon Postgres (the queue, reports, rate limits) ◄──────────────────────┘        │
                                                         Chromium ──► egress proxy ──► the web
                                                         (sandboxed)  (Smokescreen, same container)
```

- **One image, two modes** (`Dockerfile` at the repository root, `container/entrypoint.sh`):
  `api` or `worker`. The worker starts the egress proxy first and sends every browser
  connection through it.
- **The API is public with no shared secret** (decided 22 November 2026; HANDOFF §9). The
  viewer is a static site, so a secret in it would be public. The limits (per address 3 an
  hour and 10 a day, per site 10 a day, everyone 150 a day, each page of a multi-page check
  counting as one), the queue cap, the browser cap, the
  bot check (step 13) and CORS protect the API.
- **Almost nothing runs while nobody scans.** The API scales to zero; a worker exists only while
  there are audits to scan, and for about a minute twice a day to delete old ones (step 16); Neon
  pauses after 5 minutes without queries.

## What it costs

Estimates from HANDOFF §12; scan time and memory on Cloud Run are not measured yet.

| Usage | Per month |
|---|---|
| Idle, with Neon | about $0 to $1 |
| 1,000 scans | add about $1 |
| 10,000 scans | add about $5 to $10 |

What makes up the idle cost: Artifact Registry stores the images (the first 0.5 GB free, then
about $0.10 per GB a month; the repository keeps the newest 5 images, at most about 2 GB as they
share most of their layers, so at most about $0.15), and Secret Manager (a few versions of one secret: free). Cloud Run charges only
while a request or a worker runs, and has a monthly free allowance. Neon's free plan costs
nothing. Step 10 sets a budget at £10 a month; steps 14 and 15 make it, and usage itself, close
the API (below). The API's own limits: at most 150 scans a day and 2,000 a month for everyone
together, each page of a multi-page check counting as one (`probe.api.daily-limit`, `probe.api.monthly-limit`), and 20 hours of scanning a month
(`probe.api.monthly-worker-time`). To stop all charges at once, run
`deploy/gcp/teardown.sh --project`.

## Before you start

- `gcloud` installed and logged in (`gcloud auth login`), Docker Desktop running, Git Bash.
- A Neon project in **AWS London (eu-west-2)**, next to Cloud Run's London region. In Neon:
  Connect, turn **Connection pooling** on, choose **Java**, and keep that page open for step 7.
  The string looks like
  `jdbc:postgresql://ep-…-pooler.eu-west-2.aws.neon.tech/neondb?user=…&password=…&sslmode=require&channelBinding=require`.
  Never paste it anywhere but step 7's prompt.
- Your billing account id (Google Cloud console, Billing: "Billing account ID").

## The steps

From the repository root, in Git Bash. Pick a project id: ids are unique across all of Google
Cloud, so plain `probe` is taken. Steps marked **Jordan** need something only you have.

```bash
export PROJECT_ID=probe-scanner-4821        # your choice; the display name will be "probe"

deploy/local/prove.sh                       # 0. the local proof (below): must end "Every check passed"
deploy/gcp/01-create-project.sh             # 1. the project
deploy/gcp/02-link-billing.sh <BILLING-ID>  # 2. Jordan: link billing
deploy/gcp/03-enable-apis.sh                # 3. switch on Cloud Run, Artifact Registry, Secret Manager...
deploy/gcp/04-image-repository.sh           # 4. where the image is stored
deploy/gcp/05-build-and-push.sh             # 5. build here, push (about 430 MB the first time)
deploy/gcp/06-service-accounts.sh           # 6. the API's and the worker's identities
deploy/gcp/07-database-secret.sh            # 7. Jordan: paste Neon's string when asked
deploy/gcp/08-worker-job.sh                 # 8. the worker job
export ALLOWED_ORIGINS=https://www.wcagchecker.dev,https://wcagchecker.dev,https://probe-viewer.vercel.app   # the site's addresses
deploy/gcp/09-api-service.sh                # 9. the API; prints its address
deploy/gcp/10-budget.sh <BILLING-ID>        # 10. Jordan: £10 a month budget alert
deploy/gcp/11-check.sh                      # 11. a real scan through the deployed API
deploy/gcp/14-cost-stop.sh <BILLING-ID>     # 14. 80% of the budget closes the API (--reopen undoes it)
deploy/gcp/15-tripwires.sh <EMAIL>          # 15. Jordan: usage tripwires that close it in minutes, alerts, log limits
deploy/gcp/16-daily-cleanup.sh --now        # 16. a worker twice a day, which deletes scans past their 7 days
deploy/vercel/firewall.sh                   # the site's Vercel firewall: bot check, 1,000 requests a minute
```

**What stops a bill running away.** Three layers; whichever trips first closes the API.

1. **The API's own limits, at once.** Scans per visitor (3 an hour, 10 a day), per network
   (20 an hour per IPv4 /24 or IPv6 /48), per site (10 a day) and for everyone (150 a day, 2,000
   a month, and 20 hours of scanning a month). Every request: 600 a minute per address;
   screenshots 30 a minute per address and 1 GB an hour for everyone. A screenshot is stored at
   2 MB at most; a scanned page may make 400 requests (100 per host); a failing scan is tried
   twice. All behind Cloudflare's bot check, which the API refuses to start without. The API
   runs at most 3 instances, a worker at most 30 minutes.
2. **Tripwires, within minutes (step 15).** Cloud Monitoring watches usage itself, not the bill:
   more than 30,000 API requests in 10 minutes, 1 GiB sent in an hour, 2 GiB of logs in an hour
   or 40 worker runs in an hour each close the API and email you. Warnings that only email:
   more than 500 refusals (429) in 10 minutes, the first sign of being spammed; server errors;
   the cost stop failing; the API not answering. That last one asks `/readyz`, which doesn't
   touch the database, so Neon can sleep; a database that is down shows only as server errors.
3. **The budget, hours later (step 14).** Billing data arrives hours late, so this is the last
   net: at 80% of the £10 budget the cost stop closes the API. Emails at 50%, 80% and 100%, and
   when Google forecasts the month will reach 80%.

Closing the API removes its public access: Cloud Run refuses every visitor (403) without
starting anything, and no new scans are accepted (ones already queued may still be finished, by a
worker already running or by step 16's). Request logs below 500 aren't stored (step 15), so a flood
against a closed API costs nothing. `deploy/gcp/14-cost-stop.sh --reopen` opens it again. The
site on Vercel is static files behind Vercel's bot check and a limit of 1,000 requests a minute
per address (deploy/vercel/firewall.json).

### Testing the safety net

Before launch, and after changing step 14 or 15: send the cost stop a tripwire alert by hand and
watch the API close. It is closed for the minute this takes.

```bash
gcloud pubsub topics publish probe-budget --project=$PROJECT_ID \
  --message='{"version":"1.2","incident":{"state":"open","policy_name":"probe-tripwire: test by hand"}}'
# within a minute: 403
curl -s -o /dev/null -w '%{http_code}\n' "$(gcloud run services describe probe-api --project=$PROJECT_ID \
  --region=europe-west2 --format='value(status.url)')/readyz"
deploy/gcp/14-cost-stop.sh --reopen          # then 200 again
```

The function's log (Cloud Run, service `probe-cost-stop`) says "Closed the API to the public:
tripwire alert 'probe-tripwire: test by hand' opened".

Then step 12, Vercel (below), and the two checks after it.

What each step does, in plain words:

1. **Project.** A Google Cloud project is a box that holds everything and is billed as one.
2. **Billing.** Links the project to your billing account. Nothing is charged until something
   runs.
3. **Services.** Switches on the Google services used: Cloud Run, Artifact Registry, Secret
   Manager, IAM, and budgets. Switching one on costs nothing.
4. **Image repository.** Artifact Registry stores the container image, in London. A clean-up
   rule keeps the newest 5 images. Also lets your Docker push to it with your gcloud login.
5. **Build and push.** Builds the image on your machine and pushes it. Built locally rather
   than with Cloud Build so that the image deployed is the very one the local proof tested (the
   script checks, and asks before pushing anything else), and so no build account or bucket is
   needed. The image is tagged with the git commit (with
   `-dirty` if you have uncommitted changes) and the later steps deploy it **by digest**
   (`sha256:…`), so what runs can't change behind your back. The digest is kept in
   `deploy/gcp/.last-image` (not committed).
6. **Service accounts.** Two identities, with no project-wide roles: `probe-api` may read the
   database secret and start the worker job; `probe-worker` may only read the secret. Neither
   has a key file: Cloud Run hands them short-lived tokens.
7. **Database secret.** Creates the secret `probe-db-url` (stored in London only) and asks you
   to paste Neon's string. It goes to Secret Manager through a pipe, never as an argument, so it
   is not in your shell history or on screen. Run again to replace it.
8. **Worker job.** One task, `--max-retries 0` (the queue retries audits itself, through its
   lease), 30-minute task limit, 2 CPUs and 3 GB. The API's account may start it.
9. **API service.** Public (`--allow-unauthenticated`, ingress all), 0 to 3 instances, 40
   requests at once each, 1 CPU and 1 GB, extra CPU while starting (Java starts faster), a
   startup check on `/readyz`. Prints the API's address.
10. **Budget.** Emails the billing admins at 50%, 90% and 100% of £10 in a month. The currency
    must be your billing account's.
11. **Check.** `/readyz`, then a real scan of https://example.com/ through the API: it should
    start a worker and finish as `done` within about a minute (the first time, the worker's
    cold start is the slowest part).

Step 16, **the daily clean-up**: Cloud Scheduler starts the worker job at 04:15 and 16:15 UTC with
an identity of its own, `probe-cleanup`, which may do only that. The worker deletes scans that
finished more than `probe.retention` ago, as it does after every scan, so they go even in a week
nobody scans. `--now` only starts a run: check it finished
(`gcloud run jobs executions list --job=probe-worker --region=europe-west2 --project=$PROJECT_ID`).

### Settings the scanner reads in production

Set by steps 8 and 9; listed so you know what each is.

| Variable | Where | What |
|---|---|---|
| `PROBE_DB_URL` | both, from Secret Manager | Neon's pooled JDBC URL. The app forces `sslmode=verify-full` (certificate and host name checked); Flyway uses the same URL without `-pooler` (`jobs.ProdDatabase`). |
| `PROBE_ENVIRONMENT` | both | `prod`: the Spring profile added to `api` or `worker` (`application-prod.properties`) |
| `PROBE_GCP_PROJECT`, `PROBE_GCP_REGION`, `PROBE_WORKER_JOB` | API | which job the API starts |
| `PROBE_API_ALLOWED_ORIGINS` | API | the viewer's address(es), for CORS |
| `PROBE_TURNSTILE_SECRET` | API, from Secret Manager | Cloudflare Turnstile's secret key (step 13). Unset: the bot check is off. |
| `PROBE_BROWSER_SANDBOX` | worker | unset (on). See "Chromium's sandbox". |
| `PROBE_DB_SSLMODE` | either | unset (`verify-full`). `require` only if the certificate check ever fails; it still encrypts. |

`probe.api.trusted-proxy-hops` is 1 in production: Cloud Run's front end appends the visitor's
address as the last entry of `X-Forwarded-For`. Check it once (below).

## Step 12: Vercel (the viewer)

The viewer is `web/`, a static export; no code changes are needed for the hosted scan.

1. Vercel, Add New Project, import the GitHub repository.
2. **Root Directory:** `web`. Leave **"Include files outside the root directory in the Build
   Step"** on: the build reads `../schema/` to generate its types.
3. **Framework Preset:** Next.js. **Build Command:** `npm run build` (the default; it runs
   `npm run types` first). **Install Command:** `npm ci`. **Output:** leave the default (Vercel
   serves the static export). Node.js 22 or later.
4. **Environment variable:** `NEXT_PUBLIC_PROBE_API` = the address step 9 printed (for example
   `https://probe-api-xxxxx-nw.a.run.app`), for Production (and Preview if you want previews to
   scan). It is read **at build time**: after changing it, redeploy.
5. Enable Vercel's "skip build when nothing in this folder changed" (FRONTEND-PLAN §7).

The order, because each side needs the other's address: deploy the viewer once without the
variable (the scan box shows "coming soon") to learn its address; run step 9 with
`ALLOWED_ORIGINS` set to it; then set `NEXT_PUBLIC_PROBE_API` in Vercel and redeploy. If you
later add a custom domain, add it to `ALLOWED_ORIGINS` (comma-separated) and run step 9 again.

## Step 13: the bot check (Cloudflare Turnstile)

Scans then need a token from Cloudflare Turnstile's widget on the scan form; scripts without one
are refused. Most people see nothing; when Cloudflare is unsure, it shows one checkbox.

1. In Cloudflare (a free account): **Turnstile, Add widget**. Hostnames: the viewer's (for
   example `probe-viewer.vercel.app`, and any custom domain). Widget mode: **Managed**. It gives
   a **site key** (public) and a **secret key** (secret).
2. In Vercel: `NEXT_PUBLIC_TURNSTILE_SITE_KEY` = the site key, for Production. It is read at
   build time: redeploy.
3. `deploy/gcp/13-bot-check.sh`: paste the secret key when asked. It goes to Secret Manager
   (`probe-turnstile-secret`) through a pipe, only the API's account may read it, and the API
   gets it as `PROBE_TURNSTILE_SECRET`. Step 9 keeps it on every redeploy.
4. `deploy/gcp/11-check.sh` should now say the bot check is on (its scan has no token). Scan a
   page from the viewer to see a whole scan through.

Do 2 before 3: once the API's check is on, a viewer without the site key can't scan. To switch
it off, remove the secret from the service (`gcloud run services update probe-api
--remove-secrets=PROBE_TURNSTILE_SECRET`) and delete the secret, or step 9 adds it back.

The viewer also sends security headers with every page (`web/vercel.json`): no framing by other
sites, no type guessing, a strict referrer policy, and no camera, microphone or location.

## After the first deploy: two checks

### Chromium's sandbox

Chromium's sandbox is what stops a malicious page that exploits a bug in Chromium's renderer
from doing anything outside that renderer. It is **on** in the image. It needs to create user
namespaces. On Docker's default seccomp profile, a normal user may not (tested: Chromium then
refuses to start, "No usable sandbox"); with that allowed, it works as a normal user (tested).

On Cloud Run it **cannot be tested without deploying**, and Google's documentation points both
ways: the container contract says "basic security profiles, similar to seccomp security
profiles for Docker, are applied around each of your containers", while the execution
environments page says the second generation (which jobs always use) has "full Linux
compatibility, including support for all system calls, namespaces". Nothing about seccomp or
capabilities can be set on Cloud Run: the Container resource has no security context, and the
contract forbids "adding or removing Linux kernel capabilities". So there is nothing to
configure; it either works or it doesn't.

The worker checks at start (`container/entrypoint.sh`). After step 11, read the worker's log:

```bash
gcloud --project="$PROJECT_ID" logging read \
  'resource.type=cloud_run_job AND resource.labels.job_name=probe-worker AND textPayload:"entrypoint:"' \
  --limit=5 --freshness=1h --format='value(textPayload)'
```

- **"user namespaces available; Chromium's sandbox is on"**: done; nothing to change.
- **"Chromium's sandbox cannot start here"** (the job exits with code 71 and scans nothing; the
  audit stays queued): Cloud Run refuses it. Then it is your decision whether to run without the
  sandbox: `PROBE_BROWSER_SANDBOX=false deploy/gcp/08-worker-job.sh`. What that costs, and what
  still holds:
  - A page that exploits a Chromium bug could then run code as the worker's user. That code
    could open network connections itself, around the egress proxy, and read the worker's
    environment, which includes the database connection string. With it, it could read or change
    the scanner's tables. It could also ask the metadata server for the worker account's token,
    which can read that same secret and nothing else.
  - What still holds: the worker is not root and setuid programs don't work on Cloud Run; it
    has **no VPC**, so there is no private network behind it to reach (only the internet and
    Google's metadata server); each execution is a fresh, separate small virtual machine that is
    destroyed when the queue is empty, so nothing persists between executions; the account
    can do nothing else in the project.
  - It would take a working Chromium exploit, which is rare and valuable. Keeping Playwright
    (and so Chromium) current, which Dependabot proposes weekly, shortens how long a known one
    works. A narrower database role for the worker (later work) would limit what the connection
    string allows.

### Checking X-Forwarded-For

`probe.api.trusted-proxy-hops=1` assumes Cloud Run's front end appends exactly one entry (the
visitor's address) to whatever `X-Forwarded-For` the visitor sent. Google does not document
this; a community report shows `"<sent>, <observed>"`. Check it once:

```bash
gcloud --project="$PROJECT_ID" run services update probe-api --region=europe-west2 \
  --update-env-vars=LOGGING_LEVEL_DEV_PROBE_API=DEBUG
deploy/gcp/11-check.sh        # sends a made-up X-Forwarded-For: 198.51.100.77 (use a URL
                              # not scanned in the last hour: a cache hit isn't counted)
gcloud --project="$PROJECT_ID" logging read \
  'resource.type=cloud_run_revision AND textPayload:"X-Forwarded-For"' --limit=3 --freshness=15m \
  --format='value(textPayload)'
gcloud --project="$PROJECT_ID" run services update probe-api --region=europe-west2 \
  --remove-env-vars=LOGGING_LEVEL_DEV_PROBE_API
```

(Spring lowercases logger names taken from environment variables, so the variable names the
`dev.probe.api` package, not the `ClientAddress` class.) Checked on 22 November 2026: Cloud
Run gave `[<sent>, <visitor>]`, so one trusted hop is right.

The line names networks, not addresses, so no visitor's full address is logged. It should read
`X-Forwarded-For [198.51.100.0/24, <your network>] … counted as <your network>` (your network:
`curl -s https://api.ipify.org` with its last number as `0/24`; for an IPv6 address, its first
three groups and `::/48`). If the list has another entry after your network, the setting is
wrong: tell Claude, don't change it by guesswork. The last command turns the logging off again
(it logs a line for every request).

## The local proof (`deploy/local/`)

`deploy/local/prove.sh` builds the production image and runs it with Docker: Postgres, the API,
the worker with its proxy, and three stand-ins (`proof/ProofLab.java`): an attacker's site, an
internal service that counts every connection it gets (the trap), and a DNS server we control.
`deploy/local/prove.sh --break-proxy` runs the same with the proxy told to allow the lab's
private network: the proxy checks must then fail (and they do: the trap gets 9 connections from
the attack page and 1 from the rebinding scan, which then finishes as `done` with the internal
service's answer as its report).

**Proved** (each is a check in `prove.sh`):

- a real public scan (https://example.com/) end to end: API, queue, worker, Chromium with its
  sandbox on, through the proxy (`CONNECT example.com:443` seen in its log), report and
  screenshot served; the worker exits 0 after draining, and exits at once with an empty queue;
- **the proxy blocks on its own**: a page loaded by the CLI (none of S2's in-process checks)
  through the same proxy tries images, a frame, fetch, a redirect, WebSockets from the page and
  from a dedicated worker, preconnects, a name resolving to the trap, the trap as IPv4-mapped
  IPv6, the metadata address 169.254.169.254 and 127.0.0.1: the trap gets no connection, and the
  proxy's log shows each refused (so loopback went through the proxy, not around it);
- **DNS rebinding is closed**: a name answers a public address to the API's and the worker's own
  checks and the trap's address to the proxy's lookup. The audit fails as `blocked-address`
  ("the scanner's network proxy refused it", or, when Playwright's proxy client cuts the proxy's
  answer short, "the page couldn't be loaded, and the name points to a private address") and the
  trap gets no connection. Without the proxy,
  S2 alone let that one request through;
- where user namespaces are refused, the worker stops with exit code 71 and a clear message
  rather than scanning without the sandbox; `/livez` and `/readyz` answer, other Actuator
  endpoints are not exposed.

**Argued, not proved here:**

- Cloud Run specifics (sandbox, `X-Forwarded-For`, `jobs.run` permissions, Neon's certificate
  and pooler): only the real deploy shows them. The checks above are how to see them.
- Preconnect: through a proxy, Chromium's preconnect only opens a connection to the proxy; no
  connection to the target is made until a request, which the proxy checks. The trap saw none.
- `localhost` written as a name: Chromium did not send it to the proxy in the test (most
  likely its own Local Network Access check stopped it first; not confirmed), so for that one
  case the proxy is not what was shown to stop it. 127.0.0.1 itself was shown to go through the
  proxy and be refused, and the proxy resolves `localhost` to a loopback address it refuses.
- That Smokescreen connects to exactly the address it checked: from its source
  (`net.DialTimeout(network, event.ResolvedAddr, …)` after the check); the rebinding test is
  the observable consequence.
- With the proxy in front, S2's "check the address the driver connected to" sees the proxy, so
  it is skipped for that one address; the proxy's own check replaces it.

## The egress proxy: why this shape

- **Smokescreen** (Stripe; `container/egress-proxy.flags`): resolves the name itself, refuses
  private, loopback, link-local (metadata), CGNAT and IPv4-in-IPv6 addresses by default, and
  connects to the address it checked. The flags add the rest of `UrlGuard`'s ranges, so the two
  agree. It is maintained (commits in November 2026). The **v1** line is used, pinned to a
  commit: v2 has no release tag yet and its README warns its API will change.
- **In the worker's container, not a sidecar.** Cloud Run jobs do support sidecars (generally
  available since April 2025), but Google does not document what happens to a sidecar when the
  main container exits; a proxy that kept running could keep the task alive (and billed) until
  its 30-minute limit. A sidecar would also share the worker's network (localhost), so it would
  isolate little. Instead `tini` starts the entrypoint, which starts the proxy, waits until it
  accepts connections, then starts the worker; if either stops, the other is stopped.
- **Everything goes through it.** Chromium is launched with `--proxy-server` and no bypass list
  except Playwright's own `<-loopback>`, which means "loopback goes through the proxy too"; the
  worker refuses to start if `PLAYWRIGHT_DISABLE_FORCED_CHROMIUM_PROXIED_LOOPBACK` is set, which
  would undo that. The Playwright driver's fetches (S2 fetches every request through the driver)
  use the browser's proxy. The database connection does not use it (JDBC knows nothing of it).
  In production the worker refuses to start without a proxy (`probe.worker.require-proxy`).
- **Not enforced by the network.** Within the container nothing *forces* a process through the
  proxy. That would need the proxy outside the worker plus a firewall: the worker's traffic sent
  into a VPC ("all traffic" egress), firewall rules allowing only the proxy and Neon, and Cloud
  NAT to reach Neon; more setup and a standing cost, so it is later work. With Chromium's
  sandbox on, the renderer that runs a page's code has no network access of its own; only
  Chromium's network service connects, and it obeys the proxy setting.

## Rolling back

- **API:** every deploy is a new revision; the old ones stay. List them and send all traffic
  back to one:

  ```bash
  gcloud --project="$PROJECT_ID" run revisions list --service=probe-api --region=europe-west2
  gcloud --project="$PROJECT_ID" run services update-traffic probe-api --region=europe-west2 \
    --to-revisions=<revision-name>=100
  ```

  After a rollback, the next `09-api-service.sh` sends traffic to the new revision again.
- **Worker:** a job has no revisions; deploy an older image. The registry keeps the newest 5:

  ```bash
  gcloud --project="$PROJECT_ID" artifacts docker images list \
    europe-west2-docker.pkg.dev/$PROJECT_ID/probe/probe --include-tags
  echo "europe-west2-docker.pkg.dev/$PROJECT_ID/probe/probe@sha256:<digest>" > deploy/gcp/.last-image
  deploy/gcp/08-worker-job.sh
  ```

  An image from before 23 December 2026 keeps scans for 30 days, and the privacy page says 7. Hold
  it to 7 after step 8, which clears settings it doesn't know:
  `gcloud run jobs update probe-worker --region=europe-west2 --project=$PROJECT_ID --update-env-vars=PROBE_RETENTION=7d`.

- **Database:** migrations only add (`V3__worker_launches.sql` adds one table), so an older
  image runs on a newer database. Neon can also restore the database to an earlier time.
- **Stop everything:** `deploy/gcp/teardown.sh` (keeps the empty project) or
  `deploy/gcp/teardown.sh --project` (deletes the project; recoverable for 30 days).

## Later work

- A GitHub Actions workflow for deploying: manual only (`workflow_dispatch`), authenticating with
  Workload Identity Federation (no keys), building with Cloud Build or on the runner.
- A database role for the scanner with only the rights it needs (Flyway's migrations then run
  as the owner, separately), so a leaked connection string can do less.
- Logs as structured JSON for Cloud Logging, and an alert when the worker exits with 71 or the
  launcher logs "Could not start a worker".
- The network lock-down described under "Not enforced by the network", if the sandbox has to
  stay off on Cloud Run.
