#!/bin/bash
# Step 9: the API, as a Cloud Run service with a public address. Creates it, or deploys the last
# pushed image as a new revision (the previous one is kept, for rollback). Safe to run again.
#
#   export ALLOWED_ORIGINS=https://your-viewer.vercel.app
#   deploy/gcp/09-api-service.sh
#
# It is public on purpose, with no shared secret (decided 22 November 2026, HANDOFF §9): the
# viewer is a static site, so any secret in it would be public. The limits per address, per site
# and per day, the queue cap, the browser cap, the bot check (13-bot-check.sh) and CORS protect it.
source "$(dirname "$0")/config.sh"

if [ -z "$ALLOWED_ORIGINS" ]; then
  echo "Set ALLOWED_ORIGINS to the viewer's address, for example:" >&2
  echo "  export ALLOWED_ORIGINS=https://your-viewer.vercel.app" >&2
  exit 64
fi
image=$(last_image)

# The bot check's secret (13-bot-check.sh stores it). Without it the API refuses to start in
# prod, so a deploy without it stops here, with the reason, instead of leaving a broken revision.
# (Before, a failed lookup quietly deployed the API with the bot check off.)
secrets="PROBE_DB_URL=$DB_SECRET:latest"
if ! gc secrets describe "$BOT_CHECK_SECRET" > /dev/null; then
  echo "The bot check's secret $BOT_CHECK_SECRET can't be read (above): run 13-bot-check.sh first," >&2
  echo "or check you are signed in to the right project. Nothing was deployed." >&2
  exit 1
fi
secrets="$secrets,PROBE_TURNSTILE_SECRET=$BOT_CHECK_SECRET:latest"

# --min-instances 0: scales to zero when idle (a request then waits for a cold start, a few
#   seconds). --max-instances 3: a ceiling on cost; each instance handles --concurrency 40.
# --cpu-boost: extra CPU while starting, so Java starts faster; billed only then.
# --timeout 30s: no request needs longer (scans run in the worker).
# --startup-probe: Cloud Run sends traffic once /readyz answers (Spring Boot has started).
# --set-env-vars with "^@^": the values are separated by @ instead of commas, because the list
#   of origins may itself contain commas.
gc run deploy "$SERVICE" \
  --region="$REGION" \
  --image="$image" \
  --service-account="$API_ACCOUNT" \
  --args=api \
  --allow-unauthenticated --ingress=all \
  --min-instances=0 --max-instances=3 --concurrency=40 \
  --cpu=1 --memory=1Gi --cpu-boost \
  --timeout=30s \
  --startup-probe="httpGet.path=/readyz,httpGet.port=8080,periodSeconds=2,timeoutSeconds=2,failureThreshold=30" \
  --set-secrets="$secrets" \
  --set-env-vars="^@^PROBE_ENVIRONMENT=prod@PROBE_GCP_PROJECT=$PROJECT_ID@PROBE_GCP_REGION=$REGION@PROBE_WORKER_JOB=$JOB@PROBE_API_ALLOWED_ORIGINS=$ALLOWED_ORIGINS" \
  --labels=app=probe

# The service's own ceiling, as well as the revision's: 3 instances across every revision
# taking traffic (it was 20, left from when the service was created).
gc run services update "$SERVICE" --region="$REGION" --max=3 > /dev/null

url=$(gc run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')
echo
echo "The API is at $url"
echo "Set NEXT_PUBLIC_PROBE_API=$url in Vercel (deploy/README.md, step 11)."
