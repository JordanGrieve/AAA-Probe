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

1. Start from `main`, up to date, with nothing uncommitted: `git switch main && git pull && git status`.
   `05-build-and-push.sh` tags the image with the commit and adds `-dirty` for uncommitted work;
   a dirty image is one nobody can rebuild.
2. Know the project: `export PROJECT_ID=<the project id>` (`gcloud projects list`). Every step
   reads `deploy/gcp/config.sh`.
3. Check what changed since the last release: a new `service/src/main/resources/db/migration/V<n>__*.sql`
   runs on the API's start (Flyway). Migrations only add, so the old image keeps working on the
   new database; a migration that drops or renames breaks rollback and needs its own plan.

## Release

```bash
deploy/local/prove.sh                 # must end "Every check passed" (Docker; builds the real image)
deploy/local/prove.sh --break-proxy   # only after changing the proxy, Dockerfile or deploy/container/: must FAIL
deploy/gcp/05-build-and-push.sh       # pushes the image prove.sh tested; asks before pushing any other
deploy/gcp/08-worker-job.sh           # the worker, by digest (deploy/gcp/.last-image)
export ALLOWED_ORIGINS=https://www.wcagchecker.dev,https://wcagchecker.dev,https://probe-viewer.vercel.app
deploy/gcp/09-api-service.sh          # the API, by digest; prints its address
deploy/gcp/11-check.sh                # /readyz, then a real scan of https://example.com/ through the API
```

`ALLOWED_ORIGINS` must list all three of the site's addresses every time step 9 runs: it is the
API's CORS list, and leaving one out breaks the scan box on that address with no error on the
API's side.

## After

- `11-check.sh` ends with an audit `done`. It spends one scan of your own address's limit (3 an
  hour), so don't loop it.
- Open https://www.wcagchecker.dev in a browser and run one scan from the scan box. Use a
  browser, not `curl`: Vercel's bot check answers scripts with a 429 challenge page, which looks
  like an outage and is not.
- Read the API's and the worker's logs for errors (Cloud Run, services `probe-api` and job
  `probe-worker`).
- If the API answers **403 to everyone**, the cost stop has closed it (a budget or tripwire
  alert, `deploy/README.md` "What stops a bill running away"). Find out why before reopening:
  `deploy/gcp/14-cost-stop.sh --reopen`.
- Write down what is live (the commit, the image digest in `deploy/gcp/.last-image`, the API
  revision) in the PR or release note, so the next release knows what it replaces.

## Roll back

`deploy/README.md`, "Rolling back", has the commands. In short: the API keeps its old revisions
(`gcloud run services update-traffic probe-api --to-revisions=<revision>=100`); the worker job
has none, so point `deploy/gcp/.last-image` at an older digest from Artifact Registry and run
`deploy/gcp/08-worker-job.sh`. The website rolls back in Vercel's dashboard (Promote an older
deployment), which `deploy/README.md` does not cover yet.
