#!/bin/bash
# Settings shared by every script in deploy/gcp/. Each script reads this file first ("source").
# Nothing here is secret. Change a value here, not in the scripts.
#
# PROJECT_ID must be set before running anything, for example:
#   export PROJECT_ID=probe-scanner-4821
# Project ids are unique across all of Google Cloud, so plain "probe" is taken: add something.
# The project's display name is "probe".
#
# shellcheck disable=SC2034 # the values below are used by the scripts that read this file

set -euo pipefail

# Git Bash on Windows rewrites arguments that look like Unix paths: the startup probe's
# "/readyz" reached Cloud Run as "C:/Program Files/Git/readyz" and the API never started.
# Exclude only the arguments that carry such paths (turning the rewriting off everywhere,
# MSYS_NO_PATHCONV, breaks gcloud's own launcher). Elsewhere this does nothing.
export MSYS2_ARG_CONV_EXCL="--startup-probe="

if [ -z "${PROJECT_ID:-}" ]; then
  echo "Set PROJECT_ID first, for example: export PROJECT_ID=probe-scanner-4821" >&2
  exit 64
fi

PROJECT_NAME="probe"
# London. Cloud Run, Artifact Registry and Secret Manager all keep their data here.
REGION="europe-west2"

# Artifact Registry: where the container image is stored.
REPOSITORY="probe"
IMAGE="$REGION-docker.pkg.dev/$PROJECT_ID/$REPOSITORY/probe"

# The two halves of the scanner, and the identity each runs as.
SERVICE="probe-api"
JOB="probe-worker"
API_ACCOUNT="probe-api@$PROJECT_ID.iam.gserviceaccount.com"
WORKER_ACCOUNT="probe-worker@$PROJECT_ID.iam.gserviceaccount.com"

# The daily clean-up (16-daily-cleanup.sh): Cloud Scheduler's job, and the identity it uses.
CLEANUP_SCHEDULE="probe-daily-cleanup"
CLEANUP_ACCOUNT="probe-cleanup@$PROJECT_ID.iam.gserviceaccount.com"

# The Secret Manager secret that holds Neon's connection string.
DB_SECRET="probe-db-url"
# The Secret Manager secret that holds Cloudflare Turnstile's secret key (13-bot-check.sh).
BOT_CHECK_SECRET="probe-turnstile-secret"

# Web pages allowed to call the API from a browser (CORS): the viewer's address on Vercel,
# comma-separated if more than one. 09-api-service.sh needs it, for example:
#   export ALLOWED_ORIGINS=https://your-viewer.vercel.app
ALLOWED_ORIGINS="${ALLOWED_ORIGINS:-}"

# Where 05-build-and-push.sh writes the image it pushed (its digest), for the deploy scripts.
LAST_IMAGE_FILE="$(dirname "${BASH_SOURCE[0]}")/.last-image"

# Every gcloud command names the project, so your default gcloud project is never changed.
gc() { gcloud --project="$PROJECT_ID" "$@"; }

# The image the deploy scripts use: exactly the one last pushed, by digest.
last_image() {
  if [ ! -s "$LAST_IMAGE_FILE" ]; then
    echo "No image yet: run 05-build-and-push.sh first" >&2
    exit 65
  fi
  cat "$LAST_IMAGE_FILE"
}
