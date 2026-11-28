#!/bin/bash
# Step 8: the worker, as a Cloud Run Job. The API starts one execution when an audit is queued;
# it scans until the queue is empty, then exits. Nothing runs (or is paid for) in between.
# Creates the job, or updates it to the last pushed image. Safe to run again.
#
# PROBE_BROWSER_SANDBOX: leave unset (Chromium's sandbox on). Only if the first scan's log says
# "Chromium's sandbox cannot start here", read deploy/README.md "Chromium's sandbox" and run
#   PROBE_BROWSER_SANDBOX=false deploy/gcp/08-worker-job.sh
source "$(dirname "$0")/config.sh"

image=$(last_image)
sandbox_env=""
if [ "${PROBE_BROWSER_SANDBOX:-true}" = false ]; then
  sandbox_env=",PROBE_BROWSER_SANDBOX=false"
fi

# --tasks 1 --parallelism 1: an execution is one worker. Several executions may run at once
#   (the API starts at most probe.worker.max-running of them).
# --max-retries 0: a worker that crashes is not restarted by Cloud Run; the queue's lease does
#   that job, for each audit (another worker takes it over once the lease runs out).
# --task-timeout 30m: a worker that has not finished by then is stopped, a ceiling on what one
#   stuck worker can cost. It drains the queue with up to 3 others (up to 50 audits, each at
#   most 2 minutes: 25 minutes each at worst); its audits go back to the queue when their
#   leases run out, for the next worker.
# --cpu 2 --memory 3Gi: Chromium and the JVM (HANDOFF §5: 2 to 3 GB). Jobs always run in the
#   second-generation environment (a small virtual machine of its own).
gc run jobs deploy "$JOB" \
  --region="$REGION" \
  --image="$image" \
  --service-account="$WORKER_ACCOUNT" \
  --args=worker \
  --tasks=1 --parallelism=1 --max-retries=0 \
  --task-timeout=30m \
  --cpu=2 --memory=3Gi \
  --set-secrets="PROBE_DB_URL=$DB_SECRET:latest" \
  --set-env-vars="PROBE_ENVIRONMENT=prod$sandbox_env" \
  --labels=app=probe

# The API's account may start this job, and do nothing else with it. (roles/run.invoker on a job
# grants run.jobs.run.)
gc run jobs add-iam-policy-binding "$JOB" --region="$REGION" \
  --member="serviceAccount:$API_ACCOUNT" --role=roles/run.invoker > /dev/null
echo "Job $JOB runs $image; $API_ACCOUNT may start it."
