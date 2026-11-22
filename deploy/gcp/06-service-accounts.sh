#!/bin/bash
# Step 6: the two identities the scanner runs as. A service account is a Google account for a
# program. They get no project-wide roles at all; steps 7 and 8 give each exactly what it needs:
#   probe-api     may read the database secret, and may start the worker job (nothing else)
#   probe-worker  may read the database secret (nothing else)
# Safe to run again.
source "$(dirname "$0")/config.sh"

create() { # create <name> <description>
  if gc iam service-accounts describe "$1@$PROJECT_ID.iam.gserviceaccount.com" > /dev/null 2>&1; then
    echo "Service account $1 exists already."
  else
    gc iam service-accounts create "$1" --display-name="$2"
  fi
}

create probe-api "Probe API (Cloud Run service)"
create probe-worker "Probe worker (Cloud Run job)"
