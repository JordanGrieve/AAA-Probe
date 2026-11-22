#!/bin/bash
# Step 10: a monthly budget for this project, which emails the billing account's admins at 50%,
# 90% and 100% of it. A budget is an alarm, not a limit: Google does not stop anything when it
# is reached. (deploy/README.md says how to stop everything at once.)
#
#   deploy/gcp/10-budget.sh <billing-account-id> [amount]     amount defaults to 10GBP
#
# The currency must be the billing account's own (a GBP account takes GBP). Safe to run again:
# an existing budget of the same name is left as it is.
source "$(dirname "$0")/config.sh"

account="${1:-}"
amount="${2:-10GBP}"
if [ -z "$account" ]; then
  echo "usage: $0 <billing-account-id> [amount, e.g. 10GBP]" >&2
  exit 64
fi
name="probe ($PROJECT_ID) monthly"

# The budgets API is billed to (and enabled in) this project.
existing=$(gcloud billing budgets list --billing-account="$account" --billing-project="$PROJECT_ID" \
  --format='value(displayName)' | grep -Fx "$name" || true)
if [ -n "$existing" ]; then
  echo "Budget '$name' exists already."
  exit 0
fi

gcloud billing budgets create --billing-account="$account" --billing-project="$PROJECT_ID" \
  --display-name="$name" \
  --budget-amount="$amount" \
  --calendar-period=month \
  --filter-projects="projects/$PROJECT_ID" \
  --threshold-rule=percent=0.5 \
  --threshold-rule=percent=0.9 \
  --threshold-rule=percent=1.0
echo "Budget '$name' of $amount a month created."
