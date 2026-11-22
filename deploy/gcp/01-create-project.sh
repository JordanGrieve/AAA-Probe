#!/bin/bash
# Step 1: create the Google Cloud project that holds everything Probe runs. Safe to run again.
source "$(dirname "$0")/config.sh"

if gcloud projects describe "$PROJECT_ID" > /dev/null 2>&1; then
  echo "Project $PROJECT_ID exists already."
else
  gcloud projects create "$PROJECT_ID" --name="$PROJECT_NAME"
  echo "Created project $PROJECT_ID ($PROJECT_NAME)."
fi
