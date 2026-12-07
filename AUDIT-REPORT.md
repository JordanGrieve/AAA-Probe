# Skills audit: Probe engine

**A record from November 2026, not the current state.** This audit was run on the first engine
branch, before the hosted scanner, the website or ENGINEERING.md existed. All three things it
says block the hosted scanner (§5) have been dealt with since: every URL goes through `UrlGuard`
and the egress proxy; the probes run in a world of their own (the note added to §3's table); and
the image is built by the `Dockerfile` with Chromium's headless shell only and its libraries
listed by hand, about 430 MB to push (deploy/README.md). The later audit of the whole repository
is in pull requests #84 and #85.

Branch `audit/skills-baseline`, cut from `engine/v1-skeleton` at `fe9cfaa`. Nothing pushed,
nothing merged, nothing committed to `main`.

The project rules came from `HANDOFF.md`, since there is no CLAUDE.md, AGENTS.md, README or
style guide. Where a skill's taste disagreed with HANDOFF.md, HANDOFF.md won.

**Stack:**
- Java 25 (Temurin) and Spring Boot 4.1.3 (CLI runner).
- Playwright for Java 1.64 with headless Chromium.
- Jackson 3 and the Maven wrapper (Maven 3.9.11).
- One browser-side probe in plain JS (`probes/contrast.js`).
- CI is one GitHub Actions workflow (`.github/workflows/ci.yml`).

## 1. Baseline checks: before and after

All commands run from `service/` with `JAVA_HOME` set to JDK 25.

| Check | Before (`fe9cfaa`) | After (`HEAD`) |
|---|---|---|
| Typecheck (`compile test-compile`) | Passes. The only warnings come from Maven's own `sun.misc.Unsafe` use, not from the code. | Passes. |
| Lint | **Not configured** (a finding in itself) | javac `-Xlint:all -Werror`: **0 warnings**, and any new warning fails the build |
| Tests (`test`) | 107 run, 0 failures | **122 run, 0 failures** |
| Build (`clean verify`) | Succeeds in about 13s; the jar is 220 MB | Succeeds in about 23s; the jar is 220 MB |

- **Why the build is slower:** the new `ProbeTimeoutTest` starts a child JVM and waits out a 5s deadline.
- **When it was run:** after the last code edit. Only markdown changed after that (the two skills and this report), and the build reads neither.

## 2. Fixed

Critical findings: none.

Important findings:

| # | Finding | Commit |
|---|---|---|
| 1 | **No per-audit deadline.** A page that never finishes loading (`ProbeCli.java`, `PageLoader.withPage`) hung the CLI, and the CI job with it, until the runner killed it. Now `probe.timeout` (120s) applies: the CLI kills the browser processes and exits with code 3. | `15c8800` |
| 2 | **The fix shown was not the fix verified.** The report offered a CSS rule built on the generated selector, but verification had applied the colour inline as `!important`. A weaker selector could lose to the site's own CSS. Now the report gives exactly the declaration that was verified. | `d1f108a` |
| 3 | **Logs went to stdout.** Any WARN line would corrupt the JSON report for `jq` or the Action. Logs now go to stderr. | `cd40dec` |
| 4 | **Text that fails at every pixel of a non-uniform ground went to "needs a human"** (`ContrastAudit.humanReason`). For example, #777 on a #fff→#f5f5f5 gradient had no fixes shown. Now only text that is missed at the worst pixel but met at the best goes to a person. Fixture case added. | `6eda6f9` |
| 5 | **The report didn't say whether the colour scheme took effect** (HANDOFF §3). It only echoed a constant. Now it reads `matchMedia` back from the page. | `7d70802` |
| 6 | **No lint.** javac lint is now on, and warnings fail the build. | `bd65b04` |
| 7 | **Misspelt `data-expect-*` keys were silently ignored**, so their fixture cases passed without checking anything (`ContrastCaseChecks`). Each test now lists the keys it reads, and the ink test requires exactly one of ink or skip. This also fixes the misleading "expected skip 'null'" message. | `4d39273` |

Nits fixed:

| Finding | Commit |
|---|---|
| `PageLoader.load` and `LoadedPage` were dead code. `ProbeScripts.load` was wider than it needed to be. | `7d122a2` |
| The Maven wrapper didn't check the distribution's checksum. SHA-256 is now pinned; a tampered value was tried and refused. | `3faa904` |
| The self-test comment claimed the CLI and service run the self-test. | `8043dae` |
| No dependency updates or security-fix alerts beyond a one-off manual check. Dependabot now covers `service/pom.xml` and the pinned actions, weekly. It starts working once the repo is on GitHub; Dependabot alerts and security updates are switched on in the repo settings there. | `493288f` |
| Colour arithmetic was duplicated (two copies of the sRGB curve, two hex formatters), and `fixes` imported `probes.contrast` only for colour types. It now lives in a new `dev.probe.colour` package that imports nothing else from the project. Done after Jordan approved it. | `13a7f09` |

**Red checks:** I broke the thing each new test guards and watched the test fail before trusting it:
- #1: timeout
- #2: CSS declaration
- #3: stderr
- #4: old rule restored
- #5: Chromium set to dark while the report said light
- #7: a misspelt key, and a missing ink key
- Wrapper checksum: a wrong value

## 3. Not fixed

| Finding | Severity | Why not / decision needed |
|---|---|---|
| **"Hidden" text is counted as Not tested.** Text hidden with `display:none` etc. is listed with reason `hidden`. | Decided: keep | Jordan chose to keep listing it: the report says what was not measured, even when that adds lines. No change. |
| **No SSRF guard; `file://` is accepted.** | Important for the hosted scanner, n/a for the CLI | The CLI deliberately takes `file://` for local pages. HANDOFF §9's rules (block private ranges, re-check after redirects, no `file://`) must be built into the hosted scanner before it takes outside URLs. |
| **The probe is installed in the page's own JS world under a `Symbol.for` global**, so a hostile page could tamper with it. | Important before hosting | Needs Playwright isolated worlds or a fresh-context design. That's an architecture change, not a minimum fix. **Fixed since (December 2026, `c2d1217`):** every probe and axe-core run in a Chromium isolated world of Probe's own (`probes.ProbeWorld`, over CDP), where the page's scripts can neither replace them nor the built-ins they call; `PageAuditTamperTest` checks it on a page that tries both. Still in the page's own world: `browser`'s settling, evidence boxes and bot check, which judge nothing against a rule. A page can still notice what the probes do to its DOM and change what it shows; that is cloaking, which no world can stop. |
| **Three full measure passes per audit** (measure, then one verification per level) | Nit (performance) | Correct but slow on long pages. Merging the AA and AAA verification passes is possible; do it once performance matters. |
| **The jar is 220 MB**, about 205 MB of it Playwright's driver bundle. | Nit | Matters for the Cloud Run image. Deal with it during containerisation (slim driver, or a Playwright base image). |
| **The app starts as CLI-only.** It has no profile for the future API. | Nit | Belongs to the hosted-scanner step. |
| **No per-finding note** of how the ground was sampled (HANDOFF §11). | Nit | The conditions and limitations are reported. A per-finding note is a report-format decision. |
| **`groundPixels` is computed but never read** | Nit | Harmless; remove it or show it when the report format is next revisited. |
| **Fixes are verified on the element, not at rule level** | Maybe | Rule-level verification would need trustworthy selectors. The `Fix.css` field documentation now says it was verified on this element. |
| **Duplicated test setup** across the fixture tests | Nit | Each test class is short and readable; a shared base class would hide the setup. |
| **Add the level (AAA) to the conditions** | No change needed | Every finding already carries both AA and AAA results, so one level field would mislead. |

## 4. Skills skipped or partial

| Skill | Status | Why |
|---|---|---|
| `security-review` | **Could not run** | It is hard-wired to `git diff origin/HEAD...` and the repo has no remote. `secure-code-review` and `owasp-security` covered the same ground: auth, input validation, secrets, injection, XSS/CSRF and dependencies. |
| `github-actions-generator` | Skipped | CI already exists. `agentic-actions-auditor` audited it: no AI actions, 0 findings. Actions are pinned by SHA and permissions are read-only. |
| `accessibility`, `accessibility-review`, `agent-browser` | Skipped | There is no UI yet. The engine is a CLI that prints JSON. Run them when the hosted scanner's pages exist. |

Run in full: `simplify` (report-only), `codebase-design`, `code-review` (standards and spec), `secure-code-review`, `owasp-security`, `agentic-actions-auditor`, and a reuse/duplication search by domain noun.

New project skills: `.claude/skills/project-structure` and `.claude/skills/reuse-first`. Both are built from the real layout and import graph.

## 5. Decent level?

**Yes, for what it is today:** an engine-first CLI run locally and in CI.
- Every check passes, lint is enforced, and nothing hangs.
- stdout is clean JSON.
- Every fix shown is one that was verified.
- The fixture tests can no longer pass by accident.
- No critical findings, and no known-vulnerable dependencies.

**Not yet for the hosted scanner.** These block it:
1. The SSRF / `file://` guard (HANDOFF §9).
2. Isolating the probe from the page's JS. (Done since: see §3.)
3. The image size.

No product decisions are open from this audit.
