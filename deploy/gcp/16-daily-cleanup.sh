#!/bin/bash
# Step 16: the daily clean-up, so old scans go even when nobody is scanning.
#
# A worker deletes finished scans older than probe.retention each time it runs, but the API only
# starts one when somebody scans: in a quiet week a report could outstay the 7 days the privacy
# page gives (Jordan, 23 December 2026). So Cloud Scheduler starts one worker a day. It finds
# the queue empty, deletes what is due and exits.
#
# A scan is therefore deleted up to a day after its 7 days are over, as the privacy page says.
# The cost: Cloud Scheduler's first 3 jobs are free, a run is about a minute of the worker, and
# Neon wakes once a day.
#
#   deploy/gcp/16-daily-cleanup.sh         set it up, or update it (safe to run again)
#   deploy/gcp/16-daily-cleanup.sh --now   and start one now, to see it work
#
# Run after 08-worker-job.sh.
source "$(dirname "$0")/config.sh"

gc services enable cloudscheduler.googleapis.com

# Its own identity, which may start the worker job and do nothing else.
if ! gc iam service-accounts describe "$CLEANUP_ACCOUNT" > /dev/null 2>&1; then
  gc iam service-accounts create "${CLEANUP_ACCOUNT%%@*}" --display-name="Probe daily clean-up (Cloud Scheduler)"
fi
gc run jobs add-iam-policy-binding "$JOB" --region="$REGION" \
  --member="serviceAccount:$CLEANUP_ACCOUNT" --role=roles/run.invoker > /dev/null

# 04:15 UTC: a quiet hour. Tried again up to 3 times if Cloud Run doesn't take the request.
action=create
if gc scheduler jobs describe "$CLEANUP_SCHEDULE" --location="$REGION" > /dev/null 2>&1; then
  action=update
fi
gc scheduler jobs "$action" http "$CLEANUP_SCHEDULE" --location="$REGION" \
  --description="Starts one worker a day, which deletes scans past probe.retention" \
  --schedule="15 4 * * *" --time-zone=Etc/UTC \
  --uri="https://run.googleapis.com/v2/projects/$PROJECT_ID/locations/$REGION/jobs/$JOB:run" \
  --http-method=POST \
  --oauth-service-account-email="$CLEANUP_ACCOUNT" \
  --max-retry-attempts=3 > /dev/null
echo "$CLEANUP_SCHEDULE starts $JOB every day at 04:15 UTC."

if [ "${1:-}" = "--now" ]; then
  gc scheduler jobs run "$CLEANUP_SCHEDULE" --location="$REGION"
  echo "Started one. Its log (Cloud Run, job $JOB) should say \"Deleted ... audit(s)\"."
fi
