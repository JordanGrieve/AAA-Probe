#!/bin/bash
# The container's start command. One image, two ways to run it:
#
#   entrypoint.sh api      the HTTP API (Cloud Run service). Never browses, so no proxy.
#   entrypoint.sh worker   drains the audit queue, then exits (Cloud Run Job). Starts the
#                          egress proxy first, and sends every browser connection through it.
#
# tini (the container's first process, see the Dockerfile) passes stop signals to this whole
# process group, so Java and the proxy both hear SIGTERM when Cloud Run stops the container.
#
# Settings from the environment:
#   PROBE_ENVIRONMENT   the Spring profile added to the mode: prod (default) or compose
#   PROBE_JAVA_OPTS     replaces the default JVM options below
set -euo pipefail

mode="${1:-}"
environment="${PROBE_ENVIRONMENT:-prod}"
jar=/app/app.jar
proxy_port=4750

case "$mode" in
  api)
    # The API's memory is mostly the JVM heap.
    java_opts="${PROBE_JAVA_OPTS:--XX:MaxRAMPercentage=70 -XX:+ExitOnOutOfMemoryError}"
    # exec replaces this script with Java, so Java gets the signals directly.
    # shellcheck disable=SC2086 # java_opts is a list of options, split on purpose.
    exec java $java_opts -jar "$jar" --spring.profiles.active="api,$environment"
    ;;
  worker)
    # Chromium, not the JVM, needs most of the worker's memory: keep the heap small.
    java_opts="${PROBE_JAVA_OPTS:--XX:MaxRAMPercentage=25 -XX:+ExitOnOutOfMemoryError}"
    ;;
  *)
    echo "usage: entrypoint.sh api|worker" >&2
    exit 64
    ;;
esac

# ---- worker: check the sandbox can work, start the egress proxy, then the worker ----

# Chromium's sandbox needs to create user namespaces (with a PID and a network namespace inside).
# Docker's default seccomp profile refuses that to a normal user, and the host may too. Then
# every scan would fail at "starting the browser"; say so once, clearly, and stop instead.
# PROBE_BROWSER_SANDBOX=false turns the sandbox off (deploy/README.md says what that costs).
if [ "${PROBE_BROWSER_SANDBOX:-true}" != false ]; then
  if ! unshare --user --map-root-user --pid --net --fork true 2>/dev/null; then
    echo "entrypoint: Chromium's sandbox cannot start here: this container may not create user" \
      "namespaces (a seccomp profile or the kernel refuses them). Not scanning without it." \
      "To run without the sandbox, set PROBE_BROWSER_SANDBOX=false; see deploy/README.md first." >&2
    exit 71
  fi
  echo "entrypoint: user namespaces available; Chromium's sandbox is on" >&2
else
  echo "entrypoint: PROBE_BROWSER_SANDBOX=false: Chromium runs WITHOUT its sandbox" >&2
fi

# The flags file, without comments and blank lines, as a list of arguments.
mapfile -t proxy_flags < <(grep -vE '^[[:space:]]*(#|$)' /opt/probe/egress-proxy.flags)
smokescreen "${proxy_flags[@]}" &
proxy_pid=$!

# Wait until the proxy accepts connections (bash opens a TCP connection with /dev/tcp), so the
# first scan never starts before it. Give up after 10 seconds.
for _ in $(seq 1 100); do
  if (exec 3<>"/dev/tcp/127.0.0.1/$proxy_port") 2>/dev/null; then
    ready=yes
    break
  fi
  if ! kill -0 "$proxy_pid" 2>/dev/null; then
    break
  fi
  sleep 0.1
done
if [ "${ready:-no}" != yes ]; then
  echo "entrypoint: the egress proxy did not start; not running the worker without it" >&2
  kill "$proxy_pid" 2>/dev/null || true
  exit 70
fi

# shellcheck disable=SC2086 # java_opts is a list of options, split on purpose (as above).
java $java_opts -jar "$jar" --spring.profiles.active="worker,$environment" \
  --probe.browser.proxy="http://127.0.0.1:$proxy_port" &
java_pid=$!

# Whichever stops first: when the worker is done, stop the proxy; if the proxy dies, stop the
# worker rather than let it scan without one (its scans would fail anyway).
status=0
wait -n "$proxy_pid" "$java_pid" || status=$?
if kill -0 "$java_pid" 2>/dev/null; then
  echo "entrypoint: the egress proxy stopped; stopping the worker" >&2
  kill "$java_pid" 2>/dev/null || true
  wait "$java_pid" || true
  exit 70
fi
kill "$proxy_pid" 2>/dev/null || true
wait "$proxy_pid" 2>/dev/null || true
exit "$status"
