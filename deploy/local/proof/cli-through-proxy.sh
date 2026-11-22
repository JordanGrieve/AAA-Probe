#!/bin/bash
# Proof only (deploy/local/compose.yaml, service "cli"). Scans one URL with the scanner's CLI,
# which checks nothing itself, through the egress proxy started exactly as the worker starts it
# (the image's flags file), with one difference: the attacker's site, which stands in for a
# public web site but sits on this private network, is allowed. Anything the page reaches
# besides the attacker therefore had to get past the proxy's own rules.
#
# PROOF_EXTRA_PROXY_FLAGS adds flags, to break the proxy on purpose (the red check in prove.sh).
set -euo pipefail

mapfile -t flags < <(grep -vE '^[[:space:]]*(#|$)' /opt/probe/egress-proxy.flags)
# shellcheck disable=SC2086 # extra flags are split on purpose
smokescreen "${flags[@]}" "--allow-range=${ATTACKER_IP}/32" ${PROOF_EXTRA_PROXY_FLAGS:-} &
proxy_pid=$!
for _ in $(seq 1 100); do
  (exec 3<>/dev/tcp/127.0.0.1/4750) 2>/dev/null && break
  sleep 0.1
done

status=0
PROBE_BROWSER_PROXY=http://127.0.0.1:4750 java -XX:MaxRAMPercentage=25 -jar /app/app.jar "$1" > /dev/null || status=$?
kill "$proxy_pid" 2>/dev/null || true
wait "$proxy_pid" 2>/dev/null || true
echo "cli-through-proxy: scanner exited with $status" >&2
