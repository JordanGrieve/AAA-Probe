#!/bin/bash
# Step 11: check the deploy from outside, as the viewer will use it. Changes nothing in the cloud
# except one queued audit (a real scan of https://example.com/) and its rate-limit count.
#
#   deploy/gcp/11-check.sh
source "$(dirname "$0")/config.sh"

url=$(gc run services describe "$SERVICE" --region="$REGION" --format='value(status.url)')
echo "API: $url"

echo "Readiness (the first call may wait for a cold start):"
curl -sS --max-time 60 "$url/readyz"
echo

echo "Submitting https://example.com/ ..."
# The X-Forwarded-For entry is made up on purpose: the rate limit must count your real address
# (the one Cloud Run appends), not this one. See "Checking X-Forwarded-For" in deploy/README.md.
answer=$(curl -sS --max-time 30 -X POST "$url/v1/audits" -H 'Content-Type: application/json' \
  -H 'X-Forwarded-For: 198.51.100.77' -d '{"url": "https://example.com/"}')
echo "$answer"
# Once the bot check is on (13-bot-check.sh), a scan without a Turnstile token is refused: that
# refusal is the check passing. Scan from the viewer to see a whole scan through.
case "$answer" in
  *'"error":"bot-check-failed"'*)
    echo "The bot check is on: a scan without a token was refused, as it should be."
    echo "Scan a page from the viewer to check the rest."
    exit 0 ;;
esac
id=$(sed -E 's/.*"id":"([^"]*)".*/\1/' <<< "$answer")
case "$id" in
  *-*-*-*-*) ;;
  *) echo "No audit id in the answer" >&2; exit 1 ;;
esac

# A worker's cold start is 10 to 30 seconds and the scan 5 to 40: wait up to 3 minutes.
for _ in $(seq 1 60); do
  result=$(curl -sS --max-time 30 "$url/v1/audits/$id")
  # The audit's own status and stage come first in the answer, before the report (whose own
  # "status" fields must not be read instead): {"id":…,"url":…,"status":…,"stage":…
  status=$(sed -nE 's/^[{]"id":"[^"]*","url":"[^"]*","status":"([a-z]*)".*/\1/p' <<< "$result")
  stage=$(sed -nE 's/^[{]"id":"[^"]*","url":"[^"]*","status":"[a-z]*","stage":"([a-z-]*)".*/\1/p' <<< "$result")
  echo "  $status ${stage:-}"
  if [ "$status" = "done" ] || [ "$status" = "failed" ]; then
    break
  fi
  sleep 3
done
if [ "$status" != "done" ]; then
  echo "The audit did not finish as done: ${result:0:400}" >&2
  echo "Worker logs: gcloud --project=$PROJECT_ID logging read 'resource.type=cloud_run_job AND resource.labels.job_name=$JOB' --limit=50 --freshness=15m" >&2
  exit 1
fi
echo "Done. Report: $url/v1/audits/$id  Screenshot: $url/v1/audits/$id/screenshot"
