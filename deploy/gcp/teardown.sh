#!/bin/bash
# Removes what the deploy scripts created, so nothing more can be charged. Asks first.
#
#   deploy/gcp/teardown.sh             delete the service, the job, the images, the secrets and
#                                      the service accounts; keep the (empty) project
#   deploy/gcp/teardown.sh --project   delete the whole project instead (everything in it,
#                                      including billing for it). Google keeps a deleted project
#                                      for 30 days, during which `gcloud projects undelete` brings
#                                      it back.
#
# The budget (step 10) belongs to the billing account, not the project; delete it in the
# console's Billing > Budgets & alerts if you want it gone. Neon is separate: delete the database
# there.
source "$(dirname "$0")/config.sh"

if [ "${1:-}" = "--project" ]; then
  read -r -p "Delete the WHOLE project $PROJECT_ID? Type its id to confirm: " answer
  [ "$answer" = "$PROJECT_ID" ] || { echo "Not deleted."; exit 1; }
  gcloud projects delete "$PROJECT_ID" --quiet
  exit 0
fi

read -r -p "Delete Probe's service, job, images, secrets and accounts in $PROJECT_ID? Type yes: " answer
[ "$answer" = yes ] || { echo "Nothing deleted."; exit 1; }

# Each step goes on if the thing is already gone, so this can be run again after a failure.
gc scheduler jobs delete "$CLEANUP_SCHEDULE" --location="$REGION" --quiet || true
gc run services delete "$SERVICE" --region="$REGION" --quiet || true
gc run jobs delete "$JOB" --region="$REGION" --quiet || true
gc artifacts repositories delete "$REPOSITORY" --location="$REGION" --quiet || true
gc secrets delete "$DB_SECRET" --quiet || true
gc secrets delete "$BOT_CHECK_SECRET" --quiet || true
gc iam service-accounts delete "$API_ACCOUNT" --quiet || true
gc iam service-accounts delete "$WORKER_ACCOUNT" --quiet || true
gc iam service-accounts delete "$CLEANUP_ACCOUNT" --quiet || true
rm -f "$LAST_IMAGE_FILE"
echo "Done. The project $PROJECT_ID is still there (empty); delete it with: $0 --project"
