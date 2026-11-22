#!/bin/bash
# Step 3: switch on the Google Cloud services Probe uses. Enabling one costs nothing by itself.
# Safe to run again (enabling an enabled service does nothing).
source "$(dirname "$0")/config.sh"

# run: Cloud Run (the API and the worker). artifactregistry: stores the container image.
# secretmanager: keeps Neon's connection string. iam: the service accounts.
# billingbudgets: the budget alert in step 10.
gc services enable \
  run.googleapis.com \
  artifactregistry.googleapis.com \
  secretmanager.googleapis.com \
  iam.googleapis.com \
  billingbudgets.googleapis.com
echo "Services enabled."
