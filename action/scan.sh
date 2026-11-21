#!/usr/bin/env bash
# Scans each URL in $URLS (one per line) in its own process, filling the results folder that
# "probe summary" reads. The folder layout is defined in ResultsFolder.java:
#   page-001.url  page-001.exit  page-001.json  page-001.err  page-001.jpg
# The .jpg is the evidence screenshot the report names. It can show personal data on the page,
# so it only goes where the report goes: this folder, and the artifact the user asked for.
#
# A separate process per page means the per-page deadline (probe.timeout) can stop a page
# that hangs without losing the pages after it.
#
# Inputs (environment): URLS, TIMEOUT, JAVA_HOME_PROBE, JAR, BROWSERS
# Output: results=<folder> in $GITHUB_OUTPUT
set -uo pipefail
# Not set -e: a page that fails is recorded and the loop moves on.

if ! [[ "$TIMEOUT" =~ ^[0-9]+(ms|s|m|h)$ ]]; then
  echo "::error title=Probe::timeout must look like 90s, 2m or 500ms, not: $TIMEOUT"
  exit 2
fi

# A new folder per run, so calling the action twice in one job keeps both runs' reports.
results="$(mktemp -d "$RUNNER_TEMP/probe-results-XXXXXX")"

count=0
while IFS= read -r line || [ -n "$line" ]; do
  # Trim spaces at both ends; skip blank lines and # comments.
  url="${line#"${line%%[![:space:]]*}"}"
  url="${url%"${url##*[![:space:]]}"}"
  if [ -z "$url" ] || [ "${url:0:1}" = "#" ]; then
    continue
  fi
  count=$((count + 1))
  base="$(printf '%s/page-%03d' "$results" "$count")"
  printf '%s\n' "$url" > "$base.url"

  echo "::group::Scanning $url"
  PLAYWRIGHT_BROWSERS_PATH="$BROWSERS" "$JAVA_HOME_PROBE/bin/java" -Dprobe.timeout="$TIMEOUT" -jar "$JAR" "$url" \
    --screenshot "$base.jpg" > "$base.json" 2> "$base.err"
  code=$?
  printf '%s\n' "$code" > "$base.exit"
  cat "$base.err"
  echo "Exit code $code"
  echo "::endgroup::"
done <<< "$URLS"

if [ "$count" -eq 0 ]; then
  echo "::error title=Probe::No URLs to scan. Put one URL per line in the urls input."
  exit 2
fi
echo "results=$results" >> "$GITHUB_OUTPUT"
