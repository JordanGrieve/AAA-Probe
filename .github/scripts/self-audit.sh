#!/bin/bash
# Probe's audit of its own site, run by .github/workflows/web.yml: scans each URL with the
# command-line tool, one process per page, into a results folder (the layout
# service/src/main/java/dev/probe/summary/ResultsFolder.java reads), then summarises it with
# `probe summary` into the run's summary page and fails the step the way the summary says.
#
#   .github/scripts/self-audit.sh <urls-file> <results-folder>
#
# Environment: JAVA (the java binary), JAR (Probe's jar), PLAYWRIGHT_BROWSERS_PATH (where
# Chromium is), FAIL_ON (AAA, AA or never; default AAA), TIMEOUT (per page; default 120s),
# GITHUB_STEP_SUMMARY (set by the runner; the summary goes to stdout without it).
#
# One process per page, so a page that hangs is stopped at its own deadline without losing the
# others. Blank lines and lines starting with # in the URLs file are skipped.
set -uo pipefail

urls_file="$1"
results="$2"
fail_on="${FAIL_ON:-AAA}"
timeout="${TIMEOUT:-120s}"
summary="${GITHUB_STEP_SUMMARY:-/dev/stdout}"
mkdir -p "$results"

count=0
while IFS= read -r line || [ -n "$line" ]; do
  # Trim surrounding whitespace.
  url="${line#"${line%%[![:space:]]*}"}"
  url="${url%"${url##*[![:space:]]}"}"
  if [ -z "$url" ] || [ "${url:0:1}" = "#" ]; then
    continue
  fi
  count=$((count + 1))
  base="$(printf '%s/page-%03d' "$results" "$count")"
  printf '%s\n' "$url" > "$base.url"

  echo "::group::Scanning $url"
  "$JAVA" -Dprobe.timeout="$timeout" -jar "$JAR" "$url" --screenshot "$base.jpg" > "$base.json" 2> "$base.err"
  code=$?
  printf '%s\n' "$code" > "$base.exit"
  cat "$base.err"
  echo "Exit code $code"
  echo "::endgroup::"
done < "$urls_file"

if [ "$count" -eq 0 ]; then
  echo "::error title=Probe::No URLs to scan in $urls_file."
  exit 2
fi

"$JAVA" -jar "$JAR" summary --fail-on "$fail_on" "$results" >> "$summary"
code=$?

# The summary's exit codes (cli/SummaryCommand.java).
case "$code" in
  0) echo "Done. The run's summary lists what was measured." ;;
  1) echo "::error title=Probe::Some pages could not be scanned. See the run's summary."; exit 1 ;;
  4) echo "::error title=Probe::Failures at fail-on: $fail_on. The run's summary lists each one, with a fix where Probe computed one."; exit 1 ;;
  2) echo "::error title=Probe::The summary refused its input. See the output above."; exit 1 ;;
  *) echo "::error title=Probe::The summary could not be written (exit code $code)."; exit 1 ;;
esac
