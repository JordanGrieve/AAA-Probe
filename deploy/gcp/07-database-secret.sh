#!/bin/bash
# Step 7: keep Neon's connection string in Secret Manager, and let the API and the worker read it.
#
# The string is typed (or pasted) when asked and goes straight to Secret Manager through a pipe:
# it is never a command-line argument, never shown, never written to a file or to shell history.
#
# In Neon: your project, Connect, turn "Connection pooling" on, choose Java. It looks like
#   jdbc:postgresql://ep-....-pooler.eu-west-2.aws.neon.tech/neondb?user=...&password=...&sslmode=require&channelBinding=require
#
# Run again to replace the string (a new version is added; the old one stays until disabled).
# Running it with nothing typed only (re)grants access.
source "$(dirname "$0")/config.sh"

if gc secrets describe "$DB_SECRET" > /dev/null 2>&1; then
  echo "Secret $DB_SECRET exists already."
else
  # Created empty. Kept in London only.
  gc secrets create "$DB_SECRET" --replication-policy=user-managed --locations="$REGION"
fi

# -s: what is typed is not shown. -r: backslashes are kept as typed.
read -r -s -p "Paste Neon's JDBC connection string (Enter alone to skip): " url
echo
if [ -n "$url" ]; then
  case "$url" in
    jdbc:postgresql://*) ;;
    *) echo "That isn't a JDBC URL (it must start jdbc:postgresql://). In Neon, choose Java." >&2; exit 65 ;;
  esac
  printf '%s' "$url" | gc secrets versions add "$DB_SECRET" --data-file=-
  echo "Stored a new version of $DB_SECRET."
fi
unset url

# Only these two accounts may read it, and only this one secret.
for account in "$API_ACCOUNT" "$WORKER_ACCOUNT"; do
  gc secrets add-iam-policy-binding "$DB_SECRET" \
    --member="serviceAccount:$account" --role=roles/secretmanager.secretAccessor > /dev/null
  echo "$account may read $DB_SECRET."
done
