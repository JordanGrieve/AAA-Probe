---
name: release-scanner
description: How to put a merged engine change live on Probe's hosted scanner (the Cloud Run API "probe-api" and worker job "probe-worker") — the local proof, building and pushing the image, deploying it by digest, the real-scan check afterwards, what a 403 for everyone means, and rolling back. Use this whenever someone asks to deploy, release, ship, redeploy or roll back the scanner or API, after merging a change to service/, probes/, content/, the Dockerfile or deploy/container/, or when the live API misbehaves after a deploy. Not for the website: Vercel deploys web/ by itself from main.
---

# Release the hosted scanner

The scanner does not deploy itself. Merging to `main` deploys the **website** (Vercel builds
`web/` when a push to `main` changes it), but the API and the worker run whatever image was last
pushed by hand from a laptop (`deploy/README.md`, "The steps"). So an engine change is not live
until someone does this. Everything here runs from the repository root in Git Bash, with
`gcloud` logged in and Docker running. Steps that only Jordan can do (billing, secrets, the alert
email) are marked so in `deploy/README.md`; never invent or print a secret value.

## Before

1. Release from a clean checkout of `main` in a worktree of its own (ENGINEERING.md §2: other
   sessions may be using the main folder, and `main` may already be checked out there):
   `git fetch origin && git worktree add --detach ../wt-release origin/main`, then work in
   `../wt-release`. `05-build-and-push.sh` tags the image with the commit and adds `-dirty` for
   uncommitted work; a dirty image is one nobody can rebuild. It also writes
   `deploy/gcp/.last-image` in that worktree, which steps 8 and 9 read.
2. Know the project: `export PROJECT_ID=<the project id>` (`gcloud projects list`). Every step
   reads `deploy/gcp/config.sh`.
3. Check what changed since the last release: a new `service/src/main/resources/db/migration/V<n>__*.sql`
   runs on the API's start (Flyway). Migrations only add, so the old image keeps working on the
   new database; a migration that drops or renames breaks rollback and needs its own plan.

**When the change is one the website states** (how long scans are kept, `probe.retention`, on the
privacy page), deploy the worker before the PR into `main` merges, from a clean checkout of
`staging`: the site goes live on that merge, and must not promise what the scanner doesn't do yet.

## Release

```bash
deploy/local/prove.sh                 # must end "Every check passed" (Docker; builds the real image)
deploy/local/prove.sh --break-proxy   # only after changing the proxy, Dockerfile or deploy/container/: must FAIL
deploy/gcp/05-build-and-push.sh       # pushes the image prove.sh tested; asks before pushing any other
deploy/gcp/08-worker-job.sh           # the worker, by digest (deploy/gcp/.last-image)
deploy/gcp/16-daily-cleanup.sh        # the twice-a-day clean-up (safe to run again; --now starts one)
export ALLOWED_ORIGINS=https://www.wcagchecker.dev,https://wcagchecker.dev,https://probe-viewer.vercel.app
deploy/gcp/09-api-service.sh          # the API, by digest; prints its address
deploy/gcp/11-check.sh                # /readyz, then a scan request without a bot-check token
```

`ALLOWED_ORIGINS` must list all three of the site's addresses every time step 9 runs: it is the
API's CORS list, and leaving one out breaks the scan box on that address with no error on the
API's side.

## After

- `11-check.sh` proves the API is up and answering. With the bot check on (it is, since step 13),
  its scan request has no Turnstile token, so the API refuses it as `bot-check-failed` and the
  script stops there with "The bot check is on": that is a pass, and **no worker has run yet**.
- So prove the worker from the site: open https://www.wcagchecker.dev in a browser and scan a
  page nobody has scanned in the last hour (`probe.api.cache-window` is 1h: a repeat is answered
  from the cache and never reaches the new worker). It should go Queued, Starting browser,
  Loading page, Measuring, then show a report. Use a browser, not `curl`: Vercel's bot check
  answers scripts with a 429 challenge page, which looks like an outage and is not. Each scan
  spends one of your own address's 3 an hour.
- Read the logs for that scan: the worker job `probe-worker` should show it claimed and finished,
  and `probe-api` no errors (Cloud Run, Logs).
- If the API answers **403 to everyone**, the cost stop has closed it (a budget or tripwire
  alert, `deploy/README.md` "What stops a bill running away"). Find out why before reopening:
  `bash deploy/gcp/14-cost-stop.sh --reopen` (that script isn't marked executable in git, so call
  it through `bash` on macOS or Linux).
- Write down what is live (the commit, the image digest in `deploy/gcp/.last-image`, the API
  revision) in the PR or release note, so the next release knows what it replaces.

## Roll back

`deploy/README.md`, "Rolling back", has the commands in full. The API keeps its old revisions:

```bash
gcloud --project="$PROJECT_ID" run revisions list --service=probe-api --region=europe-west2
gcloud --project="$PROJECT_ID" run services update-traffic probe-api --region=europe-west2 \
  --to-revisions=<revision-name>=100
```

The worker job has no revisions: point `deploy/gcp/.last-image` at an older digest from Artifact
Registry and run `deploy/gcp/08-worker-job.sh`. The website rolls back in Vercel's dashboard
(promote an older deployment), which `deploy/README.md` does not cover yet.
