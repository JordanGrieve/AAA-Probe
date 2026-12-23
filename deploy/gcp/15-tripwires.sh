#!/bin/bash
# Step 15: the tripwires, alerts and log limits: the fast half of the safety net.
#
# The budget's cost stop (step 14) waits for billing data, which arrives hours late. These watch
# usage itself and act within minutes:
#
# - Tripwires (deploy/gcp/monitoring/tripwire-*.json): Cloud Monitoring alert policies on API
#   requests, bytes the API sends, log volume and worker runs. Each notifies the cost stop's
#   Pub/Sub topic, and the cost stop function closes the API on any of them (its policy name
#   starts "probe-tripwire"), and emails you.
# - Warnings (warning-*.json): emails only, nothing closes. Many 429 refusals (the first sign of
#   being spammed), server errors, the cost stop itself failing, the API not answering (an
#   uptime check on /readyz, which doesn't ask the database).
# - Logs: the API's request logs below 500 are no longer stored. Every request was logged,
#   including those refused with 429 or with 403 after a stop, so a flood ran up the logging
#   bill even with the API closed. Server errors stay logged; the alerts use Cloud Run's own
#   request metrics, not the logs.
#
#   deploy/gcp/15-tripwires.sh <email for alerts>        set it all up (safe to run again)
#
# Run after 14-cost-stop.sh. Thresholds are about a hundred times a busy day: tune them in the
# JSON files once real traffic is known, and run this again.
source "$(dirname "$0")/config.sh"
# Git Bash would rewrite the uptime check's "/readyz" into a Windows path (config.sh).
export MSYS2_ARG_CONV_EXCL="$MSYS2_ARG_CONV_EXCL;--path="

email="${1:-}"
if [ -z "$email" ]; then
  echo "usage: $0 <email for alerts>" >&2
  exit 64
fi

TOPIC="probe-budget" # the cost stop's topic (14-cost-stop.sh)
POLICIES="$(dirname "$0")/monitoring"
UPTIME_CHECK="probe-api-health"
# Never /actuator/health: it asks the database, and six places asking every 5 minutes kept Neon
# awake until its free monthly allowance ran out (19 December 2026: no scans until the reset).
UPTIME_PATH="/readyz"
MONITORING="https://monitoring.googleapis.com/v3/projects/$PROJECT_ID"

gcloud pubsub topics describe "$TOPIC" --project="$PROJECT_ID" > /dev/null 2>&1 || {
  echo "No topic $TOPIC: run 14-cost-stop.sh first." >&2
  exit 1
}
number=$(gcloud projects describe "$PROJECT_ID" --format='value(projectNumber)')
token=$(gcloud auth print-access-token)

# Calls the Monitoring or Service Usage REST API (notification channels have no GA gcloud command).
# The token reaches curl on stdin (-H @-), never as an argument: arguments show in the process
# list to anyone on the machine. printf is a shell builtin, so it starts no process of its own.
rest() {
  local method="$1" url="$2" body="${3:-}"
  if [ -n "$body" ]; then
    printf 'Authorization: Bearer %s\n' "$token" |
      curl -fsS -X "$method" -H @- -H "Content-Type: application/json" "$url" -d "$body"
  else
    printf 'Authorization: Bearer %s\n' "$token" | curl -fsS -X "$method" -H @- "$url"
  fi
}

# The first "name" in a JSON answer: a resource's full name.
first_name() {
  grep -o '"name": *"[^"]*"' | head -1 | sed 's/.*"name": *"\([^"]*\)"/\1/'
}

# 1. Logs: leave the API's request logs below 500 out of storage (and out of the bill).
exclusion='name=probe-run-requests,description=Cloud Run request logs below 500 (a flood would bill them),filter=LOG_ID("run.googleapis.com/requests") AND httpRequest.status<500'
if gcloud logging sinks describe _Default --project="$PROJECT_ID" --format='value(exclusions[].name)' | grep -q probe-run-requests; then
  gcloud logging sinks update _Default --project="$PROJECT_ID" --update-exclusion="$exclusion" > /dev/null
else
  gcloud logging sinks update _Default --project="$PROJECT_ID" --add-exclusion="$exclusion" > /dev/null
fi
echo "Logs: request logs below 500 are left out."

# 2. Monitoring may publish its alerts to the cost stop's topic.
rest POST "https://serviceusage.googleapis.com/v1beta1/projects/$number/services/monitoring.googleapis.com:generateServiceIdentity" '{}' > /dev/null
gcloud pubsub topics add-iam-policy-binding "$TOPIC" --project="$PROJECT_ID" \
  --member="serviceAccount:service-$number@gcp-sa-monitoring-notification.iam.gserviceaccount.com" \
  --role=roles/pubsub.publisher > /dev/null

# 3. Where alerts go: the cost stop's topic, and your email.
channel() {
  local display="$1" body="$2" existing
  existing=$(rest GET "$MONITORING/notificationChannels?filter=display_name%3D%22${display// /%20}%22" | first_name)
  if [ -n "$existing" ]; then
    rest PATCH "$MONITORING/notificationChannels/${existing##*/}?updateMask=labels" "$body" | first_name
  else
    rest POST "$MONITORING/notificationChannels" "$body" | first_name
  fi
}
stop_channel=$(channel "probe cost stop" \
  "{\"type\":\"pubsub\",\"displayName\":\"probe cost stop\",\"labels\":{\"topic\":\"projects/$PROJECT_ID/topics/$TOPIC\"}}")
email_channel=$(channel "probe owner email" \
  "{\"type\":\"email\",\"displayName\":\"probe owner email\",\"labels\":{\"email_address\":\"$email\"}}")
echo "Alerts go to the cost stop and to $email."

# 4. The uptime check the "API not answering" warning reads.
host=$(gcloud run services describe "$SERVICE" --project="$PROJECT_ID" --region="$REGION" --format='value(status.url)')
host="${host#https://}"
check=$(gcloud monitoring uptime list-configs --project="$PROJECT_ID" \
  --filter="displayName=\"$UPTIME_CHECK\"" --format='value(name)' | head -1)
if [ -z "$check" ]; then
  gcloud monitoring uptime create "$UPTIME_CHECK" --project="$PROJECT_ID" \
    --resource-type=uptime-url --resource-labels="host=$host,project_id=$PROJECT_ID" \
    --protocol=https --port=443 --path="$UPTIME_PATH" --period=5 --timeout=10 > /dev/null
  check=$(gcloud monitoring uptime list-configs --project="$PROJECT_ID" \
    --filter="displayName=\"$UPTIME_CHECK\"" --format='value(name)' | head -1)
else
  gcloud monitoring uptime update "$check" --project="$PROJECT_ID" --path="$UPTIME_PATH" > /dev/null
fi
check_id="${check##*/}"

# 5. The policies: each replaced by the file's version, so editing a threshold and running this
# again applies it.
policy() {
  local file="$1" channels="$2" display existing filled
  filled="$(mktemp)"
  sed -e "s/__PROJECT_ID__/$PROJECT_ID/g" -e "s/__CHECK_ID__/$check_id/g" "$file" > "$filled"
  display=$(grep -o '"displayName": *"probe-[^"]*"' "$filled" | head -1 | sed 's/.*: *"\(.*\)"/\1/')
  for existing in $(gcloud monitoring policies list --project="$PROJECT_ID" \
    --filter="displayName=\"$display\"" --format='value(name)'); do
    gcloud monitoring policies delete "$existing" --project="$PROJECT_ID" --quiet > /dev/null
  done
  gcloud monitoring policies create --project="$PROJECT_ID" --policy-from-file="$filled" \
    --notification-channels="$channels" > /dev/null
  rm -f "$filled"
  echo "  $display"
}
echo "Tripwires (close the API, and email you):"
for file in "$POLICIES"/tripwire-*.json; do policy "$file" "$stop_channel,$email_channel"; done
echo "Warnings (email you):"
for file in "$POLICIES"/warning-*.json; do policy "$file" "$email_channel"; done

echo
echo "Done. To test that a tripwire really closes the API: deploy/README.md, \"Testing the safety net\"."
