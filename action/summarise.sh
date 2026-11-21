#!/usr/bin/env bash
# Writes the job summary with "probe summary" and records its exit code for the Decide step,
# which runs after the reports are uploaded.
#
# The decisions file (the decisions input, probe-decisions.json by default) is a path in the
# user's checkout. If it isn't there, the summary runs exactly as it did before decisions
# existed. If it is there but invalid, "probe summary" refuses it (exit code 2) and says why;
# that message becomes the Decide step's error.
#
# Inputs (environment): FAIL_ON, DECISIONS, JAVA, JAR, RESULTS
# Outputs ($GITHUB_OUTPUT): the summary's counts, exit-code, and problem when it refused its input
set -uo pipefail
# Not set -e: the exit code is kept, not acted on, so the reports are still uploaded.

args=(summary --fail-on "$FAIL_ON" --github-output "$GITHUB_OUTPUT")
if [ -n "$DECISIONS" ] && [ -e "$DECISIONS" ]; then
  echo "Applying the decisions in $DECISIONS."
  args+=(--decisions "$DECISIONS")
else
  echo "No decisions file at ${DECISIONS:-(none given)}, so every finding counts as it was found."
fi

errors="$(mktemp "$RUNNER_TEMP/probe-summary-XXXXXX.err")"
"$JAVA" -jar "$JAR" "${args[@]}" "$RESULTS" >> "$GITHUB_STEP_SUMMARY" 2> "$errors"
code=$?
cat "$errors" >&2
echo "exit-code=$code" >> "$GITHUB_OUTPUT"
if [ "$code" -eq 2 ]; then
  # One line, with carriage returns dropped, so it fits in one output value. The line naming
  # the decisions file if there is one: the JVM may print warnings before it.
  problem="$( (grep -m 1 -i "decisions" "$errors" || head -n 1 "$errors") | tr -d '\r')"
  echo "problem=$problem" >> "$GITHUB_OUTPUT"
fi
