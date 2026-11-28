#!/bin/bash
# Step 14: the cost stop. A Google Cloud budget only sends emails; this makes reaching it stop the
# spending. The budget (step 10) also publishes to a Pub/Sub topic; a small Cloud Run function
# (deploy/gcp/cost-stop/main.py) reads each message and, once the month's cost reaches STOP_AT
# (80%) of the budget, removes public access to the API. Cloud Run then refuses every visitor at
# its front door (403) without starting an instance, and no scans start. The same function
# closes it on the usage tripwires' alerts (step 15), which fire within minutes; billing data
# arrives hours late. It also adds an email alert for when Google forecasts the month will reach
# 80%, days before the money is spent.
#
#   deploy/gcp/14-cost-stop.sh <billing-account-id>   set it up (safe to run again)
#   deploy/gcp/14-cost-stop.sh --reopen               give the public access back, after a stop
#
# The function's service account may read and change who can call the API, and nothing else: a
# custom role with those three permissions, on the probe-api service only, plus what Eventarc
# needs to hand it messages.
source "$(dirname "$0")/config.sh"

API="probe-api"
TOPIC="probe-budget"
FUNCTION="probe-cost-stop"
ACCOUNT_NAME="probe-cost-stop"
ACCOUNT="$ACCOUNT_NAME@$PROJECT_ID.iam.gserviceaccount.com"
BUDGET="probe ($PROJECT_ID) monthly"
# The share of the budget at which the API closes.
STOP_AT="0.8"
ROLE_ID="probeApiCloser"
ROLE="projects/$PROJECT_ID/roles/$ROLE_ID"
ROLE_PERMISSIONS="run.services.get,run.services.getIamPolicy,run.services.setIamPolicy"

if [ "${1:-}" = "--reopen" ]; then
  gcloud run services add-iam-policy-binding "$API" --project="$PROJECT_ID" --region="$REGION" \
    --member=allUsers --role=roles/run.invoker > /dev/null
  echo "The API is open to the public again."
  exit 0
fi

billing_account="${1:-}"
if [ -z "$billing_account" ]; then
  echo "usage: $0 <billing-account-id>   or   $0 --reopen" >&2
  exit 64
fi

gcloud services enable cloudfunctions.googleapis.com cloudbuild.googleapis.com eventarc.googleapis.com \
  pubsub.googleapis.com run.googleapis.com --project="$PROJECT_ID"

gcloud pubsub topics describe "$TOPIC" --project="$PROJECT_ID" > /dev/null 2>&1 ||
  gcloud pubsub topics create "$TOPIC" --project="$PROJECT_ID"

gcloud iam service-accounts describe "$ACCOUNT" --project="$PROJECT_ID" > /dev/null 2>&1 ||
  gcloud iam service-accounts create "$ACCOUNT_NAME" --project="$PROJECT_ID" \
    --display-name="Closes the API when the budget is spent"
# Only what closing the API takes: read the service and its policy, and write the policy.
if gcloud iam roles describe "$ROLE_ID" --project="$PROJECT_ID" > /dev/null 2>&1; then
  gcloud iam roles update "$ROLE_ID" --project="$PROJECT_ID" --permissions="$ROLE_PERMISSIONS" --quiet > /dev/null
else
  gcloud iam roles create "$ROLE_ID" --project="$PROJECT_ID" --title="Close the Probe API" \
    --description="Read probe-api and change who may call it (the cost stop)" \
    --permissions="$ROLE_PERMISSIONS" --stage=GA > /dev/null
fi
gcloud run services add-iam-policy-binding "$API" --project="$PROJECT_ID" --region="$REGION" \
  --member="serviceAccount:$ACCOUNT" --role="$ROLE" > /dev/null
# Earlier versions of this script gave the account roles/run.admin, which could also deploy code.
gcloud run services remove-iam-policy-binding "$API" --project="$PROJECT_ID" --region="$REGION" \
  --member="serviceAccount:$ACCOUNT" --role=roles/run.admin > /dev/null 2>&1 || true
# What Eventarc needs to hand the topic's messages to the function as this account.
for role in roles/eventarc.eventReceiver roles/serviceusage.serviceUsageConsumer; do
  gcloud projects add-iam-policy-binding "$PROJECT_ID" --member="serviceAccount:$ACCOUNT" --role="$role" \
    --condition=None > /dev/null
done

gcloud functions deploy "$FUNCTION" --gen2 --project="$PROJECT_ID" --region="$REGION" \
  --runtime=python312 --source="$(dirname "$0")/cost-stop" --entry-point=stop_costs \
  --trigger-topic="$TOPIC" --service-account="$ACCOUNT" --run-service-account="$ACCOUNT" \
  --set-env-vars="API_SERVICE=projects/$PROJECT_ID/locations/$REGION/services/$API,STOP_AT=$STOP_AT" \
  --memory=256Mi --max-instances=1 --quiet
# The trigger calls the function as the same account.
gcloud run services add-iam-policy-binding "$FUNCTION" --project="$PROJECT_ID" --region="$REGION" \
  --member="serviceAccount:$ACCOUNT" --role=roles/run.invoker > /dev/null

# The budget: emails at 50%, 80% (when the API closes) and 100%, and when Google forecasts the
# month will reach 80%; and the topic, which gets the spend every half hour or so whatever the
# thresholds, so the function, not this list, decides when to close. Credits are left out, so a
# promotional credit can't hide real spending.
budget_id=$(gcloud billing budgets list --billing-account="$billing_account" --billing-project="$PROJECT_ID" \
  --filter="displayName=\"$BUDGET\"" --format='value(name)')
if [ -z "$budget_id" ]; then
  echo "No budget '$BUDGET': run deploy/gcp/10-budget.sh first." >&2
  exit 1
fi
gcloud billing budgets update "$budget_id" --billing-account="$billing_account" --billing-project="$PROJECT_ID" \
  --clear-threshold-rules \
  --add-threshold-rule=percent=0.5 \
  --add-threshold-rule=percent=0.8 \
  --add-threshold-rule=percent=1.0 \
  --add-threshold-rule=percent=0.8,basis=forecasted-spend \
  --credit-types-treatment=exclude-all-credits \
  --notifications-rule-pubsub-topic="projects/$PROJECT_ID/topics/$TOPIC"
echo "Cost stop set: when this month's spend reaches 80% of the budget, the API closes to the public."
echo "Reopen it with: $0 --reopen"
