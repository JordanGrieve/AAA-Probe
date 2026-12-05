#!/bin/bash
# The local proof: the production image, run with Docker, does what deploy/README.md says.
#
#   deploy/local/prove.sh                 build, run every check, clean up; exit 1 if any fails
#   deploy/local/prove.sh --break-proxy   the same with the proxy told to allow this private
#                                         network: the proxy checks MUST then fail (red check)
#   KEEP=1 deploy/local/prove.sh          leave the containers running afterwards
#
# Needs Docker (Docker Desktop on Windows) and curl. Uses ports 18080 (the API) and 19000 (the
# trap's counter). Takes a few minutes the first time (the image build).
#
# What each check shows is written next to it. The network, from compose.yaml:
#   172.30.0.11 api, .12 worker, .13 cli, .20 the attacker's site, .30 the trap (an internal
#   service that counts every connection it gets), .53 the DNS server we control.
# shellcheck disable=SC2015 # every `check && pass ... || fail ...` here is meant: pass only echoes
set -uo pipefail
cd "$(dirname "$0")" || exit 1
# Git Bash on Windows rewrites arguments that look like Unix paths (/opt/...) into Windows ones,
# which breaks paths inside containers. This turns that off; elsewhere it does nothing.
export MSYS_NO_PATHCONV=1

break_proxy=no
if [ "${1:-}" = "--break-proxy" ]; then
  break_proxy=yes
fi

failures=0
pass() { echo "  PASS  $*"; }
fail() { echo "  FAIL  $*"; failures=$((failures + 1)); }
api=http://localhost:18080
logs=$(mktemp -d)

# When breaking the proxy: the image's own flags plus one that allows the lab network. The worker
# reads its flags file at start, so mounting this over it changes nothing else.
worker_mount=()
cli_extra=""
if [ "$break_proxy" = yes ]; then
  echo "== --break-proxy: the proxy will ALLOW 172.30.0.0/24. The proxy checks below must FAIL."
  cp ../container/egress-proxy.flags .broken-proxy.flags
  echo "--allow-range=172.30.0.0/24" >> .broken-proxy.flags
  worker_mount=(-v "./.broken-proxy.flags:/opt/probe/egress-proxy.flags:ro")
  cli_extra="--allow-range=172.30.0.0/24"
fi

run_worker() { docker compose run --rm "${worker_mount[@]}" worker; }
submit() { curl -s -X POST "$api/v1/audits" -H 'Content-Type: application/json' -d "{\"url\": \"$1\"}"; }
id_of() { sed -E 's/.*"id":"([^"]*)".*/\1/' <<< "$1"; }
trap_count() { curl -s localhost:19000/count; }
wait_for() { # wait_for <seconds> <command...>
  local seconds=$1; shift
  for _ in $(seq 1 "$seconds"); do "$@" > /dev/null 2>&1 && return 0; sleep 1; done
  return 1
}
dns_ready() { docker compose logs --since 60s lab-dns 2>/dev/null | grep -q "listening on 53"; }

echo "== Starting Postgres, the API and the lab (building the image if needed)"
docker compose down -v --remove-orphans > /dev/null 2>&1
docker compose build api > "$logs/build.log" 2>&1 || { cat "$logs/build.log"; exit 1; }
docker compose up -d db api lab-dns lab-trap lab-attacker > /dev/null 2>&1
wait_for 120 curl -sf "$api/readyz" || { docker compose logs api | tail -40; echo "the API did not start"; exit 1; }
wait_for 60 curl -sf localhost:19000/count || { echo "the trap did not start"; exit 1; }
wait_for 60 dns_ready || { echo "the DNS server did not start"; exit 1; }
docker image inspect probe:local --format '   image size (uncompressed): {{.Size}} bytes'

echo
echo "== 1. Health endpoints answer, and say nothing else"
[ "$(curl -s "$api/livez")" = '{"status":"UP"}' ] && pass "/livez is UP" || fail "/livez"
[ "$(curl -s "$api/readyz")" = '{"status":"UP"}' ] && pass "/readyz is UP" || fail "/readyz"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$api/actuator/env")" = 404 ] && pass "/actuator/env is not exposed" || fail "/actuator/env is exposed"

echo
echo "== 2. A real public scan, end to end through the proxy, then the worker exits"
answer=$(submit https://example.com/)
id=$(id_of "$answer")
run_worker > "$logs/worker-public.log" 2>&1
status=$?
[ $status = 0 ] && pass "the worker exited with 0" || fail "the worker exited with $status"
grep -q "Queue empty after 1 audit(s); exiting" "$logs/worker-public.log" && pass "it drained one audit and exited" || fail "no 'Queue empty after 1 audit(s)'"
grep -q "Chromium's sandbox is on" "$logs/worker-public.log" && pass "Chromium's sandbox was on (Chromium refuses to start if it cannot have it)" || fail "sandbox not on"
grep "CANONICAL-PROXY-DECISION" "$logs/worker-public.log" | grep '"allow":true' | grep -q '"requested_host":"example.com:443"' \
  && pass "the proxy carried the connection to example.com:443" || fail "the proxy did not see example.com"
result=$(curl -s "$api/v1/audits/$id")
grep -q '"status":"done"' <<< "$result" && grep -q '"report":{' <<< "$result" \
  && pass "the audit is done with a report" || fail "audit: ${result:0:300}"
[ "$(curl -s -o /dev/null -w '%{http_code}' "$api/v1/audits/$id/screenshot")" = 200 ] && pass "the screenshot is served" || fail "no screenshot"

echo
echo "== 3. With nothing queued, the worker exits at once"
start=$(date +%s)
run_worker > "$logs/worker-empty.log" 2>&1
status=$?
took=$(( $(date +%s) - start ))
[ $status = 0 ] && grep -q "Queue empty after 0 audit(s); exiting" "$logs/worker-empty.log" \
  && pass "exited with 0 after ${took}s, having scanned nothing" || fail "exit $status: $(tail -3 "$logs/worker-empty.log")"

echo
echo "== 4. A page that tries to reach a private address, loaded with NO in-process checks:"
echo "      the scanner's CLI behind the same proxy (only the attacker's site is allowed)"
curl -s localhost:19000/reset > /dev/null
PROOF_EXTRA_PROXY_FLAGS="$cli_extra" docker compose run --rm cli http://172.30.0.20/escape.html > "$logs/cli.log" 2>&1
# How many times the proxy refused this exact host (Smokescreen logs one JSON line per decision).
refusals() { grep "CANONICAL-PROXY-DECISION" "$logs/cli.log" | grep '"allow":false' | grep -c "\"requested_host\":\"$1\""; }
denied() { [ "$(refusals "$1")" -ge 1 ]; }
hits=$(trap_count)
[ "$hits" = 0 ] && pass "the trap got no connection at all" || fail "the trap got $hits connection(s)"
denied 172.30.0.30 && pass "refused: http://172.30.0.30/ (image, fetch, frame, redirect target)" || fail "172.30.0.30 was not refused"
denied trap.probe-proof.test && pass "refused: a name that resolves to the trap (checked after the proxy's own lookup)" || fail "trap.probe-proof.test was not refused"
[ "$(refusals 172.30.0.30:80)" -ge 2 ] && pass "refused: WebSockets to the trap (CONNECT), from the page and from a dedicated worker" || fail "the WebSocket CONNECT was not refused"
denied 169.254.169.254 && pass "refused: the cloud metadata address 169.254.169.254" || fail "169.254.169.254 was not refused"
denied 127.0.0.1:4750 && pass "refused: loopback (127.0.0.1) went through the proxy, not around it" || fail "loopback did not reach the proxy"
grep -q '"requested_host":"\[::ffff:ac1e:1e\]"' "$logs/cli.log" && ! grep '"requested_host":"\[::ffff:ac1e:1e\]"' "$logs/cli.log" | grep -q '"allow":true' \
  && pass "refused: the trap written as IPv4-mapped IPv6" || fail "the IPv4-mapped address was not refused"

echo
echo "== 5. DNS rebinding: the name is public when the scanner checks it, private when it connects"
# A new name each run: the DNS server answers each client's first question about a name with a
# public address (1.1.1.1) and every later one with the trap's.
name="rebind-$(date +%s).probe-proof.test"
curl -s localhost:19000/reset > /dev/null
answer=$(submit "http://$name/")
id=$(id_of "$answer")
grep -q '"status":"queued"' <<< "$answer" && pass "the API checked $name (public: 1.1.1.1) and queued it" || fail "API: $answer"
run_worker > "$logs/worker-rebind.log" 2>&1
result=$(curl -s "$api/v1/audits/$id")
hits=$(trap_count)
docker compose logs lab-dns 2>/dev/null | grep "172.30.0.12 asked $name type 1" > "$logs/dns-worker.log"
# The worker caches no DNS answers (ProbeApplication), so the page's own request is checked
# against a fresh lookup. Whichever looks next, the worker's request check or the proxy as it
# connects, is told the trap's address and refuses; check 4 shows the proxy refusing such a name
# on its own.
[ "$(head -1 "$logs/dns-worker.log" | grep -c '1.1.1.1')" = 1 ] && [ "$(sed -n 2p "$logs/dns-worker.log" | grep -c '172.30.0.30')" = 1 ] \
  && pass "the worker's first check was told 1.1.1.1, the next lookup the trap's address" || fail "DNS answers: $(cat "$logs/dns-worker.log")"
[ "$hits" = 0 ] && pass "the trap got no connection (S2 alone let one request through)" || fail "the trap got $hits connection(s)"
# The refusal reaches the scanner as the worker's own request check ("<name> points to a
# private address"), as the proxy's answer ("network proxy refused") or, when Playwright's proxy
# client cuts that answer short, as a failed load the worker then looks up again.
grep -q '"code":"blocked-address"' <<< "$result" \
  && grep -qE "network proxy refused|$name points to a private address" <<< "$result" \
  && pass "the audit failed as blocked-address" || fail "audit: ${result:0:300}"

echo
echo "== 6. Where user namespaces are refused (Docker's default seccomp profile), the worker"
echo "      stops with a clear message instead of scanning without Chromium's sandbox"
docker run --rm -e PROBE_ENVIRONMENT=compose probe:local worker > "$logs/no-userns.log" 2>&1
status=$?
[ $status = 71 ] && grep -q "Chromium's sandbox cannot start here" "$logs/no-userns.log" \
  && pass "exit 71: $(head -c 90 "$logs/no-userns.log")..." || fail "exit $status: $(head -3 "$logs/no-userns.log")"

echo
if [ "${KEEP:-0}" != 1 ]; then
  docker compose down -v --remove-orphans > /dev/null 2>&1
fi
rm -f .broken-proxy.flags
echo "Logs: $logs"
if [ $failures -gt 0 ]; then
  echo "$failures check(s) FAILED"
  exit 1
fi
echo "Every check passed"
