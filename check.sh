#!/usr/bin/env bash
# The one command that runs this repository's checks (ENGINEERING.md §1). Run it from
# the repository root, in Git Bash on Windows or any POSIX shell.
#
#   ./check.sh               every area, in order: what CI runs across all its workflows
#   ./check.sh --quick       the fast ones: repo, deploy, web, and the service's compile
#   ./check.sh --changed     repo, plus only the areas this branch changes against origin/staging
#                            (CHECK_BASE=origin/main ./check.sh --changed for a branch into main)
#   ./check.sh web service   only the areas named
#   ./check.sh --list        the areas, and what each one runs
#
# Each area runs even when an earlier one failed, and the table at the end says which passed.
# The exit code is 0 only when every area that ran passed.
#
# Needs: Node 22+ (repo, web); `npm ci` in web/ (web, web-build); Python 3 (deploy); JDK 25 as
# JAVA_HOME or first on PATH (service, audit); Docker running (service: Testcontainers starts
# Postgres); Chromium for each Playwright (web-build: `npx playwright install chromium` in web/;
# service and audit: the Java one, see .claude/skills/project-structure "Commands").
# One run of web-build or audit per machine at a time: they use fixed ports (3100, 3101, 3199,
# 8000, 8001), so two worktrees checking at once collide.
# shellcheck disable=SC2329 # the area_* functions are called by name, as "$fn", in Run below
set -uo pipefail

# The areas, in the order a full run takes them. check-repo.mjs reads this line, so the areas
# ENGINEERING.md names are held to it.
AREAS=(repo deploy web web-build service audit)

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT" || exit 2

describe() {
  case "$1" in
    repo) echo "ENGINEERING.md's paths and commands exist, agent files point at it, the PR template's checklist matches, content/ and schema/ JSON parses, workflows pinned, with no key written twice and the triggers and job names branch protection needs, shell scripts parse and pass shellcheck, actionlint on the workflows" ;;
    deploy) echo "the cost stop's tests and ruff, every deploy script parses, none calls the health check that wakes the database, every JSON file under deploy/ parses" ;;
    web) echo "web/: npm run check (Prettier, ESLint + jsx-a11y, Stylelint tokens, suppressions, typecheck, Vitest with coverage floors); probes/: ESLint and Prettier" ;;
    web-build) echo "web/: npm audit of shipped deps, both static builds, Playwright browser tests (as web.yml)" ;;
    service) echo "service/: ./mvnw -B verify (javac -Werror, every JUnit test incl. Testcontainers Postgres and real Chromium, the jar)" ;;
    audit) echo "Probe scans its own built site at AAA (.github/scripts/self-audit.sh, as web.yml)" ;;
  esac
}

fail() { echo "check.sh: $*" >&2; return 1; }

# Python 3, as `python3` or `python`. On Windows `python3` can be the Microsoft Store stub, which
# exists on PATH but only prints an advert, so each candidate is run, not just found.
python_cmd() {
  local candidate
  for candidate in python3 python; do
    if "$candidate" -c 'import sys; sys.exit(0 if sys.version_info >= (3, 9) else 1)' > /dev/null 2>&1; then
      echo "$candidate"
      return 0
    fi
  done
  return 1
}

# The java the Maven wrapper will use: JAVA_HOME's when it is set (a Windows JAVA_HOME often ends
# in a backslash), else the first on PATH.
java_bin() {
  if [ -n "${JAVA_HOME:-}" ]; then
    local home="${JAVA_HOME%[/\\]}"
    echo "$home/bin/java"
  else
    echo "java"
  fi
}

# The Maven wrapper builds with JAVA_HOME. The engine needs Java 25 (pom.xml), and a machine can
# have an older JDK there while JDK 25 is first on PATH (Jordan's does). Then JAVA_HOME is pointed
# at the PATH one for this run only, and the run says so; nothing outside it changes.
require_jdk25() {
  local version
  version="$("$(java_bin)" -version 2>&1 | head -n 1)"
  case "$version" in *'"25'*) return 0 ;; esac
  case "$(java -version 2>&1 | head -n 1)" in
    *'"25'*)
      local home
      home="$(java -XshowSettings:properties -version 2>&1 | sed -n 's/^ *java\.home = //p' | tr -d '\r')"
      if [ -n "$home" ]; then
        export JAVA_HOME="$home"
        echo "check.sh: JAVA_HOME is not JDK 25 (${version:-unset}); using the JDK 25 on PATH for this run: $home" >&2
        return 0
      fi
      ;;
  esac
  fail "the service needs JDK 25, as JAVA_HOME or first on PATH; $(java_bin) says: ${version:-nothing}"
}

require_web_modules() {
  [ -d web/node_modules ] || fail "web/node_modules is missing: run 'npm ci' in web/ first"
}

# Every shell script parses. Cheap, and it catches the class of break no linter here reads.
parse_shell() {
  local script status=0
  for script in "$@"; do
    [ -f "$script" ] || continue
    bash -n "$script" || { echo "  does not parse: $script" >&2; status=1; }
  done
  return "$status"
}

# The linters CI installs at exact versions (checks.yml): shellcheck, actionlint, ruff. Without one,
# CI fails (CI is set there), so a broken install can never pass as a skip; a laptop skips that
# check, says so here and again in the table at the end.
SKIPPED_TOOLS=()
missing_tool() { # missing_tool <name> <how to install it>
  if [ -n "${CI:-}" ]; then
    fail "$1 is not installed, and CI must run it: $2"
    return 1
  fi
  echo "  !!! $1 not installed: skipped. CI runs it; to run it here: $2" >&2
  SKIPPED_TOOLS+=("$1")
}

# Every shell script git knows (tracked, or new and not ignored, as check-repo.mjs reads them), and
# the husky hooks, which have no .sh. Third-party skills (a .claude/skills/<name>/ that
# skills-lock.json names) are left out: they are upstream's files, replaced at each update.
shell_scripts() {
  local file skill
  git ls-files --cached --others --exclude-standard -- '*.sh' web/.husky | sort -u | while IFS= read -r file; do
    case "$file" in
      web/.husky/_/*) continue ;;
      .claude/skills/*)
        skill="${file#.claude/skills/}"
        grep -qF "\"${skill%%/*}\": {" skills-lock.json && continue
        ;;
    esac
    [ -f "$file" ] && echo "$file"
  done
}

# Every shell script through shellcheck, with .shellcheckrc's settings. bash -n says a script
# parses; this finds what runs wrongly: unquoted expansions, exit codes lost, `cd` failures ignored.
lint_shell() {
  local scripts=() file bare
  # A disable is for a pattern that is meant, and says why on its own line (ENGINEERING.md §4).
  # Checked whether or not shellcheck is installed: it needs only grep.
  bare="$(while IFS= read -r file; do
    grep -nHE '#[[:space:]]*shellcheck[[:space:]]+disable=[A-Za-z0-9,]+[[:space:]]*$' "$file"
  done < <(shell_scripts))"
  if [ -n "$bare" ]; then
    echo "  a shellcheck disable with no reason after it (# shellcheck disable=SC1234 # why):" >&2
    echo "$bare" >&2
    return 1
  fi
  command -v shellcheck > /dev/null || { missing_tool shellcheck "the release for your system (checks.yml names the version)"; return; }
  while IFS= read -r file; do scripts+=("$file"); done < <(shell_scripts)
  # The canary: a list that matched nothing would pass every script.
  [ "${#scripts[@]}" -ge 20 ] || fail "only ${#scripts[@]} shell scripts found to lint; is the list still read?" || return 1
  shellcheck "${scripts[@]}"
}

# actionlint on .github/workflows/: expressions, contexts, job needs and runner labels that GitHub
# only rejects when the workflow runs, and each `run:` script through shellcheck when it is here.
lint_workflows() {
  command -v actionlint > /dev/null || { missing_tool actionlint "the release for your system (checks.yml names the version)"; return; }
  actionlint
}

# The JSON in content/ and schema/ parses. The jar and the site read them, but only their builds
# would say so; this says it in a second. (deploy/'s JSON is checked in the deploy area.)
parse_json() {
  local files=() file
  while IFS= read -r file; do files+=("$file"); done < <(git ls-files --cached --others --exclude-standard -- 'content/*.json' 'schema/*.json')
  [ "${#files[@]}" -ge 5 ] || fail "only ${#files[@]} JSON files found in content/ and schema/; is the list still read?" || return 1
  node -e '
    const { readFileSync } = require("node:fs");
    let bad = 0;
    for (const file of process.argv.slice(1)) {
      try {
        JSON.parse(readFileSync(file, "utf8"));
      } catch (error) {
        console.error("  not valid JSON: " + file + ": " + error.message);
        bad = 1;
      }
    }
    process.exit(bad);
  ' "${files[@]}"
}

area_repo() {
  node .github/checks/check-repo.mjs || return 1
  parse_json || return 1
  parse_shell check.sh .github/scripts/*.sh web/.husky/pre-commit web/.husky/pre-push || return 1
  lint_shell || return 1
  lint_workflows
}

area_deploy() {
  local python
  python="$(python_cmd)" || fail "Python 3.9+ is needed for the cost stop's tests" || return 1
  (cd deploy/gcp/cost-stop && "$python" -B -m unittest -v test_main.py) || return 1
  # Ruff's lint and format check, at requirements-dev.txt's version (ruff.toml says which rules).
  # --no-cache: gcloud uploads this folder as the function, so nothing is written into it.
  local ruff_pin ruff_version
  ruff_pin="$(sed -n 's/^ruff==\([^ ]*\).*/\1/p' deploy/gcp/cost-stop/requirements-dev.txt)"
  if ruff_version="$("$python" -m ruff --version 2> /dev/null)"; then
    [ "$ruff_version" = "ruff $ruff_pin" ] ||
      fail "$ruff_version is installed, requirements-dev.txt pins $ruff_pin: $python -m pip install --require-hashes -r deploy/gcp/cost-stop/requirements-dev.txt" || return 1
    (cd deploy/gcp/cost-stop && "$python" -m ruff check --no-cache . && "$python" -m ruff format --no-cache --check .) || return 1
  else
    missing_tool ruff "$python -m pip install --require-hashes -r deploy/gcp/cost-stop/requirements-dev.txt (a venv is best)" || return 1
  fi
  # Exact versions only (ENGINEERING.md §8): a range lets the next deploy install code nobody
  # tested, and Dependabot ("pip" in .github/dependabot.yml) moves the pins instead.
  local loose requirements
  for requirements in deploy/gcp/cost-stop/requirements.txt deploy/gcp/cost-stop/requirements-dev.txt; do
    # Allowed: blank and comment lines; name (with any [extras]) == one version, then a comment or
    # a `\` going on to its hashes; and those hashes, as pip's --require-hashes reads them.
    loose="$(grep -vnE '^\s*(#.*)?$|^[A-Za-z0-9._-]+(\[[A-Za-z0-9,._-]+\])?==[0-9][0-9A-Za-z.+!]*\s*(#.*|\\)?$|^\s+--hash=sha256:[0-9a-f]{64}\s*\\?$' "$requirements")"
    if [ -n "$loose" ]; then
      echo "  $requirements: pin each package to one exact version (name==1.2.3):" >&2
      echo "$loose" >&2
      return 1
    fi
  done
  # Wider than deploy-checks.yml's list: the container's entrypoint and the proof's helper too.
  parse_shell deploy/gcp/*.sh deploy/local/*.sh deploy/local/proof/*.sh deploy/vercel/*.sh deploy/container/*.sh || return 1
  # A token as a command's argument shows in the process list to anyone on the machine
  # (ENGINEERING.md §8). Pass it on stdin instead: printf 'Authorization: Bearer %s\n' "$token" | curl -H @-
  local leak
  # A variable after "Bearer" (but not printf's %s, the safe form above), or curl's --oauth2-bearer.
  leak="$(grep -rnE 'Bearer[^%]*\$|--oauth2-bearer' deploy --include='*.sh')"
  if [ -n "$leak" ]; then
    echo "  a token is passed as an argument (send it on stdin with curl -H @-):" >&2
    echo "$leak" >&2
    return 1
  fi
  # /actuator/health asks the database, so a deploy script that has it called on a schedule keeps
  # Neon awake until its free allowance runs out (19 December 2026). /readyz doesn't.
  local wakes
  wakes="$(grep -rnE '^[^#]*/actuator/health' deploy --include='*.sh' --include='*.json')"
  if [ -n "$wakes" ]; then
    echo "  /actuator/health wakes the database (use /readyz):" >&2
    echo "$wakes" >&2
    return 1
  fi
  # Every JSON file here parses: the alert policies, the image cleanup policy, Vercel's firewall
  # rules. A broken one is otherwise found by the deploy script that sends it, half way through.
  local json found=0
  while IFS= read -r json; do
    found=$((found + 1))
    "$python" -m json.tool "$json" > /dev/null || { echo "  not valid JSON: $json" >&2; return 1; }
  done < <(git ls-files --cached --others --exclude-standard -- 'deploy/*.json')
  [ "$found" -ge 10 ] || fail "only $found JSON files found under deploy/; is the list still read?"
}

area_web() {
  require_web_modules || return 1
  (cd web && npm run check) || return 1
  # Probe's own browser-side scripts, with the website's ESLint and Prettier (probes/ has no
  # package.json; its settings are probes/eslint.config.mjs and probes/prettier.config.mjs).
  # probes/vendor/ is byte for byte as published, so neither touches it.
  web/node_modules/.bin/eslint -c probes/eslint.config.mjs --max-warnings 0 probes || return 1
  web/node_modules/.bin/prettier --check "probes/**/*.js" "probes/*.mjs" "!probes/vendor/**"
}

area_web_build() {
  require_web_modules || return 1
  # CI=1: Playwright starts its own servers on 3100, 3101 and 3199 instead of reusing ones another
  # checkout left running, and refuses a focused test.
  (cd web && npm audit --omit=dev --audit-level=high && npm run build && npm run build:scan && CI=1 npx playwright test)
}

area_service() {
  require_jdk25 || return 1
  docker info > /dev/null 2>&1 || fail "Docker must be running: the scanner's tests start Postgres with Testcontainers" || return 1
  (cd service && ./mvnw -B verify)
}

# The service's compile alone, for --quick: javac with -Xlint:all -Werror is the Java lint and
# type check, and it needs neither Docker nor a browser.
area_service_compile() {
  require_jdk25 || return 1
  (cd service && ./mvnw -B -q compile test-compile)
}

# Probe's audit of its own site, as web.yml runs it: both builds served as plain files on 8000 and
# 8001 and the mock API on 3199 (the addresses in .github/scripts/self-audit-urls.txt and the
# scan build), then the command-line tool from this checkout on every URL at --fail-on AAA.
area_audit() {
  require_jdk25 || return 1
  require_web_modules || return 1
  # A scan of an old build would pass or fail for the wrong code, so a build older than what it is
  # built from is refused here rather than scanned. web/src/generated/ is left out: every build
  # regenerates it (`npm run types`), so build:scan's run always leaves it newer than out/.
  local build newer
  for build in web/out web/out-scan; do
    if [ ! -f "$build/index.html" ]; then
      fail "$build is missing: run './check.sh web-build' first" || return 1
    fi
    newer="$(find web/src web/public schema -path web/src/generated -prune -o -type f -newer "$build/index.html" -print -quit)"
    if [ -n "$newer" ]; then
      fail "$build is older than $newer: run './check.sh web-build' first" || return 1
    fi
  done
  local jar
  jar="$(find service/target -maxdepth 1 -name 'probe-service-*.jar' ! -name '*-plain*' 2> /dev/null | sort | head -n 1)"
  if [ -z "$jar" ] || [ -n "$(find service/src/main service/pom.xml probes content -type f -newer "$jar" -print -quit)" ]; then
    echo "No jar, or one older than the engine's sources: building it without tests (./mvnw -B -q package -DskipTests)."
    (cd service && ./mvnw -B -q package -DskipTests) || return 1
    jar="$(find service/target -maxdepth 1 -name 'probe-service-*.jar' ! -name '*-plain*' | sort | head -n 1)"
  fi
  local port
  for port in 8000 8001 3199; do
    if node -e "require('net').connect($port, '127.0.0.1').on('connect', () => process.exit(0)).on('error', () => process.exit(1))"; then
      fail "port $port is already in use; stop what is on it (another checkout's server?) and run again" || return 1
    fi
  done

  local results status
  results="$(mktemp -d)"
  # Stopped however the run ends, Ctrl+C included: a server left behind holds its port, and the
  # next audit or web-build then refuses to start.
  trap stop_servers EXIT
  trap 'stop_servers; exit 130' INT TERM
  node web/scripts/serve.mjs web/out 8000 > /dev/null 2>&1 & SERVER_PIDS+=($!)
  node web/scripts/serve.mjs web/out-scan 8001 > /dev/null 2>&1 & SERVER_PIDS+=($!)
  node web/scripts/mock-api.mjs 3199 > /dev/null 2>&1 & SERVER_PIDS+=($!)
  local ready=0 _
  for _ in $(seq 1 40); do
    if curl -fsS -o /dev/null http://127.0.0.1:8000/example/ &&
      curl -fsS -o /dev/null http://127.0.0.1:8001/scan/ &&
      curl -fsS -o /dev/null http://127.0.0.1:3199/v1/audits/00000000-0000-4000-8000-000000000001; then
      ready=1
      break
    fi
    sleep 0.5
  done
  if [ "$ready" -eq 1 ]; then
    JAVA="$(java_bin)" JAR="$jar" FAIL_ON=AAA bash .github/scripts/self-audit.sh .github/scripts/self-audit-urls.txt "$results"
    status=$?
    echo "Reports and screenshots: $results"
  else
    echo "check.sh: the built site or the mock API did not start" >&2
    status=1
  fi
  stop_servers
  trap - EXIT INT TERM
  return "$status"
}

# The audit's servers. Global so the traps can reach them; started without a subshell around
# them, so the PID killed is the server's own.
SERVER_PIDS=()
stop_servers() {
  if [ "${#SERVER_PIDS[@]}" -gt 0 ]; then
    kill "${SERVER_PIDS[@]}" 2> /dev/null
    wait "${SERVER_PIDS[@]}" 2> /dev/null
    SERVER_PIDS=()
  fi
}

# What --changed runs: each area whose own files, or whose workflow, the branch changes. CI runs
# everything on the pull request into main; this is for checking a feature branch locally.
changed_areas() {
  # The branch this one will merge into: staging for a feature branch (ENGINEERING.md §3), or
  # what CHECK_BASE names (CHECK_BASE=origin/main for the big pull request into main).
  local target="${CHECK_BASE:-origin/staging}" base files
  base="$(git merge-base HEAD "$target" 2> /dev/null)" || fail "no $target to compare with: run 'git fetch origin' first" || return 1
  files="$( { git diff --name-only "$base" HEAD; git diff --name-only HEAD; git ls-files --others --exclude-standard; } | sort -u)"
  local wanted=(repo)
  grep -qE '^(deploy/|\.github/workflows/deploy-checks\.yml)' <<< "$files" && wanted+=(deploy)
  grep -qE '^(web/|schema/|\.github/scripts/|\.github/workflows/web\.yml)' <<< "$files" && wanted+=(web web-build)
  # The probes' ESLint and Prettier run in the web area, with the website's tools.
  if grep -qE '^probes/' <<< "$files" && [[ " ${wanted[*]} " != *" web "* ]]; then wanted+=(web); fi
  grep -qE '^(service/|probes/|schema/|content/|web/fixtures/|\.github/workflows/ci\.yml)' <<< "$files" && wanted+=(service)
  grep -qE '^(web/|schema/|\.github/scripts/|\.github/workflows/web\.yml)' <<< "$files" && wanted+=(audit)
  if grep -qE '^(Dockerfile|\.dockerignore|deploy/container/)' <<< "$files"; then
    echo "Note: the image changed. No area here builds it; run deploy/local/prove.sh (Docker) by hand." >&2
  fi
  # Not added here, to keep --changed fast; said instead, so a pass isn't read as more than it is.
  if grep -qE '^(service/src/main/|probes/|content/)' <<< "$files"; then
    echo "Note: the engine changed. Probe's scan of its own site runs on the new engine: web.yml does it on the PR, './check.sh web-build audit' here." >&2
  fi
  if grep -qE '^(check\.sh|\.github/workflows/checks\.yml)' <<< "$files"; then
    echo "Note: the checks themselves changed. Run './check.sh --quick' too, which runs what they define." >&2
  fi
  echo "${wanted[@]}"
}

# ── Arguments ──────────────────────────────────────────────────────────────────────────────
selected=()
quick=0
case "${1:-}" in
  --list)
    for area in "${AREAS[@]}"; do printf '%-10s %s\n' "$area" "$(describe "$area")"; done
    exit 0
    ;;
  --quick)
    quick=1
    selected=(repo deploy web service)
    ;;
  --changed)
    areas_line="$(changed_areas)" || exit 2
    read -r -a selected <<< "$areas_line"
    ;;
  -h | --help)
    # The header comment above `set`, however long it grows, without shellcheck's directive.
    sed -n '2,/^set -uo/p' "$0" | sed '$d' | grep -v '^# shellcheck ' | sed 's/^# \{0,1\}//'
    exit 0
    ;;
  "")
    selected=("${AREAS[@]}")
    ;;
  *)
    for arg in "$@"; do
      known=0
      for area in "${AREAS[@]}"; do [ "$arg" = "$area" ] && known=1; done
      if [ "$known" -eq 0 ]; then
        echo "check.sh: unknown area '$arg'. Areas: ${AREAS[*]} (or --quick, --changed, --list)" >&2
        exit 2
      fi
      selected+=("$arg")
    done
    ;;
esac

# ── Run ────────────────────────────────────────────────────────────────────────────────────
results=()
overall=0
for area in "${selected[@]}"; do
  label="$area"
  fn="area_${area//-/_}"
  what="$(describe "$area")"
  if [ "$quick" -eq 1 ] && [ "$area" = service ]; then
    fn=area_service_compile
    label="service (compile)"
    what="service/: ./mvnw -B -q compile test-compile (javac -Xlint:all -Werror; no Docker, no browser)"
  fi
  echo
  echo "━━ $label: $what"
  started=$SECONDS
  if "$fn"; then
    results+=("$(printf 'pass  %-18s %4ss' "$label" $((SECONDS - started)))")
  else
    results+=("$(printf 'FAIL  %-18s %4ss' "$label" $((SECONDS - started)))")
    overall=1
  fi
done

echo
echo "━━ check.sh"
printf '%s\n' "${results[@]}"
if [ "${#SKIPPED_TOOLS[@]}" -gt 0 ]; then
  echo "!!! Not installed here, so not run: ${SKIPPED_TOOLS[*]}. CI runs them (checks.yml)."
fi
if [ "$overall" -eq 0 ]; then
  echo "Every area that ran passed."
else
  echo "Some areas failed: see their output above."
fi
exit $overall
