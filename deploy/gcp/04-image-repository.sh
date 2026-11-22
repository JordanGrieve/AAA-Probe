#!/bin/bash
# Step 4: create the Artifact Registry repository the container image is pushed to, and tell
# your local Docker how to log in to it. Safe to run again.
source "$(dirname "$0")/config.sh"

if gc artifacts repositories describe "$REPOSITORY" --location="$REGION" > /dev/null 2>&1; then
  echo "Repository $REPOSITORY exists already."
else
  gc artifacts repositories create "$REPOSITORY" --location="$REGION" --repository-format=docker \
    --description="Probe's container images"
fi

# Keep only the newest 5 images: each is about 430 MB compressed (they share most layers), and storage over 0.5 GB is charged.
gc artifacts repositories set-cleanup-policies "$REPOSITORY" --location="$REGION" \
  --policy="$(dirname "$0")/cleanup-policy.json" --no-dry-run

# Lets `docker push` use your gcloud login for this registry (changes only your Docker settings).
gcloud auth configure-docker "$REGION-docker.pkg.dev" --quiet
