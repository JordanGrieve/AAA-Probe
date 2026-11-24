#!/bin/bash
# Step 13: switch on the bot check (Cloudflare Turnstile) on POST /v1/audits. Keeps Turnstile's
# secret key in Secret Manager, lets only the API read it, and gives it to the running API.
#
# Before running it, in Cloudflare (free): Turnstile, Add widget.
#   - Hostnames: the viewer's (for example probe-viewer.vercel.app). Tokens are only issued on
#     those, so a copy of the page elsewhere gets none.
#   - Widget mode: Managed.
# It gives a site key (public) and a secret key (secret).
#   1. Set NEXT_PUBLIC_TURNSTILE_SITE_KEY to the site key in Vercel (deploy/README.md, step 13).
#   2. Run this and paste the secret key when asked.
# Do 1 first, or nobody can scan in between: the API refuses scans without a token once on.
#
# The secret is typed (or pasted) when asked and goes straight to Secret Manager through a pipe:
# never a command-line argument, never shown, never written to a file or to shell history.
# Run again to replace it (a new version is added and the API moves to it).
source "$(dirname "$0")/config.sh"

if gc secrets describe "$BOT_CHECK_SECRET" > /dev/null 2>&1; then
  echo "Secret $BOT_CHECK_SECRET exists already."
else
  # Created empty. Kept in London only.
  gc secrets create "$BOT_CHECK_SECRET" --replication-policy=user-managed --locations="$REGION"
fi

# -s: what is typed is not shown. -r: backslashes are kept as typed.
read -r -s -p "Paste Turnstile's secret key (Enter alone to skip): " key
echo
if [ -n "$key" ]; then
  printf '%s' "$key" | gc secrets versions add "$BOT_CHECK_SECRET" --data-file=-
  echo "Stored a new version of $BOT_CHECK_SECRET."
fi
unset key

# Only the API may read it: the worker never sees a scan request.
gc secrets add-iam-policy-binding "$BOT_CHECK_SECRET" \
  --member="serviceAccount:$API_ACCOUNT" --role=roles/secretmanager.secretAccessor > /dev/null
echo "$API_ACCOUNT may read $BOT_CHECK_SECRET."

# A new revision of the API with the secret as PROBE_TURNSTILE_SECRET. 09-api-service.sh adds it
# too from now on, whenever the secret exists.
gc run services update "$SERVICE" --region="$REGION" \
  --update-secrets="PROBE_TURNSTILE_SECRET=$BOT_CHECK_SECRET:latest"
echo "The bot check is on."
