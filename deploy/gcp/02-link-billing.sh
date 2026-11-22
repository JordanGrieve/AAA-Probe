#!/bin/bash
# Step 2: connect the project to a billing account, so it may use paid services.
#
#   deploy/gcp/02-link-billing.sh 0X0X0X-0X0X0X-0X0X0X
#
# The id is on https://console.cloud.google.com/billing ("Billing account ID"), or from
# `gcloud billing accounts list`. Safe to run again.
source "$(dirname "$0")/config.sh"

account="${1:-}"
if [ -z "$account" ]; then
  echo "usage: $0 <billing-account-id>" >&2
  exit 64
fi

current=$(gcloud billing projects describe "$PROJECT_ID" --format='value(billingAccountName)')
if [ "$current" = "billingAccounts/$account" ]; then
  echo "Project $PROJECT_ID is already linked to $account."
else
  gcloud billing projects link "$PROJECT_ID" --billing-account="$account"
fi
