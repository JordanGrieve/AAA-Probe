---
name: project-structure
description: Where each kind of file goes in Probe (contrast probe JS, Spring Boot engine, fixtures, CI) and which Java packages may import which. Use before adding a file, a package, a probe, a fixture page or a test to this repo.
---

# Probe: project structure

Built from the repo as it stands on branch `audit/skills-baseline` (November 2026). HANDOFF.md is
the spec; where this file and HANDOFF.md disagree, HANDOFF.md wins and this file is out of date.

## Top level

| Path | What lives there |
|---|---|
| `ENGINEERING.md` | How work is done here: the workflow, the code standard, the checks, the skills map, the definition of done. Imported by `AGENTS.md` (and so by `CLAUDE.md`). |
| `check.sh` | The one check command (`./check.sh`, `--quick`, `--changed`, or areas). `./check.sh --list` says what each area runs. |
| `HANDOFF.md` | The project brief and rules (§9 security, §10 wording, §14 engineering rules). Read first. |
| `probes/<name>.js` | Browser-side probe code, one file per probe. A function expression returning an API object, taking the shared helpers as its one argument. No build step. |
| `probes/shared.js` | The helpers every probe shares (`selectorFor`, `htmlOf`, `isShown`), run in the same script as each probe by `ProbeScripts.installer`. Self-test: `probes/selftest/shared.html` (`probes/SharedHelpersTest`). A helper a second probe needs goes here, never pasted (reuse-first skill, "Probe JS"). |
| `probes/eslint.config.mjs`, `probes/prettier.config.mjs` | ESLint and Prettier for the probes (not `probes/vendor/`), run from the root with the website's tools by `./check.sh web`. `service/pom.xml` keeps them out of the jar. |
| `probes/vendor/` | Third-party scripts, byte for byte (`-text` in .gitattributes), each with its licence and a pinned SHA-512 that `ProbeScripts.vendored` checks every time it loads the file (refusing it otherwise). Today: axe-core, pinned by `AxeProbe.AXE_SHA512`. |
| `probes/selftest/<name>.html` | The probe's self-test page: deliberately broken cases it must keep reporting. Every new probe needs one (HANDOFF §14). `interaction.html` is the keyboard walk's and voice check's (run by `audit/InteractionAuditTest`, as their rules live in `audit.InteractionAudit`); it is also the viewer's `/example/keyboard/`. |
| `content/rules.json` | Probe's own plain-language explanation of every rule it can report: `text-contrast` plus each axe-core rule it runs. `summary`, `affects`, `owners`, `criteria`. Copied into each finding as `about` by `audit.RuleContent`. UK English, no compliance wording, never a fix. `RuleContentTest` fails if axe runs a rule with no entry, or an entry's criteria differ from axe's tags. |
| `content/wcag.json` | Every WCAG 2.2 success criterion (87, with 4.1.1 `obsolete`), its `status` (`checked` / `partly-checked` / `not-checked`) and a `note` on what a person still checks. Which rules cover a criterion is derived from rule criteria, never listed here. Read by `audit.CoverageMap`; `CoverageMapTest` holds it to WCAG 2.2's own list and to the rules. |
| `service/` | The Java engine: Spring Boot 4, Java 25, Maven wrapper. All commands run from here. One jar: the CLI (no profile), and the hosted scanner's API and worker (profiles `api`, `worker`, `local`; see `service/README.md`). |
| `schema/report.schema.json` | The report contract (JSON Schema 2020-12) between the engine and the website. Hand-written. Every object is closed (`additionalProperties: false`) and lists every field as required. `dev.probe.ReportSchemaTest` checks real reports against it. |
| `schema/decisions.schema.json` | The decisions file contract (`probe-decisions.json`, committed to the scanned site's repo): what people decided about findings. Written by people, read by `probe summary --decisions` (`summary.DecisionsFile`, which checks it by hand: the validator is test-only). |
| `schema/decision-key-vectors.json`, `schema/decisions-examples.json` | Test data for the decisions file: a finding's key and fingerprint (`FindingKeyTest` checks every vector against `web/fixtures/`), and valid / invalid decisions files (`DecisionsFileTest` checks the schema and the Java reader). Change the key or the file format: change these first. |
| `web/` | The website: Next.js (App Router), TypeScript strict, static export (`out/`), npm. No server code. The landing page, the hosted scan's reports and the bundled examples; no page opens report files. See `web/README.md`. |
| `web/src/lib/` | The website's plain logic, unit tested: `report.ts` (parse, version check), `derive.ts` (counts, fix-group display), `crop.ts`, `words.ts` (all wording), `finding-key.ts` (the one id for a finding: detail links), `findings.ts` (the findings list and its filters), `url-state.ts` (tab and filters in the query), `markdown.ts` (copy as GitHub issue / Markdown, escaped), `agent-prompt.ts` (the report as a Markdown prompt for a coding agent), `coverage.ts`, `charts.ts` (the numbers behind the overview's charts), `scan-api.ts` (the hosted scanner's address from `NEXT_PUBLIC_PROBE_API`, and its API client: submit, get, the answers as plain results), `scan-poll.ts` (polling an audit until it finishes, with back-off), `links.ts` (the site's own paths), `print.ts` (printed header and footer). Put new logic here, not in components. |
| `web/src/components/`, `web/src/app/` | React components and the pages (`/` the landing page, `/example/`, `/example/<name>/`, `/scan/?id=` a hosted scan's progress and report, `/r/?id=` its permalink). One stylesheet, `src/app/globals.css`, on the design tokens in `src/app/tokens.css` (the only file with raw colours, sizes, weights, radii or layers; Stylelint checks). Standards: `web/STANDARDS.md`. |
| `web/src/generated/` | Types generated from the schema by `npm run types`. Not committed; never edit. |
| `web/tests/unit/`, `web/tests/e2e/` | Vitest (logic, in Node) and Playwright (the built site). Both read `web/fixtures/` through `web/tests/fixtures.ts`; don't hand-write reports. `web/tests/wording.ts` lists the banned verdict words. |
| `web/fixtures/` | Real reports for the viewer's tests and its bundled example, written by `ReportSchemaTest` only when run with `-Dprobe.writeFixtures=true` (file URLs replaced). Regenerate them after changing the report. |
| `.github/scripts/` | `self-audit.sh`: Probe's audit of its own site, run by `web.yml`. It runs the CLI once per URL in `self-audit-urls.txt` into a results folder (`summary.ResultsFolder`'s layout), then `probe summary --fail-on AAA`. Shell only runs things; logic belongs in Java (`summary`). |
| `.github/checks/` | `check-repo.mjs`: the repository-wide checks (`./check.sh repo`, part of `checks.yml`'s quick checks), Node's standard library and git only. It also holds the workflows to the triggers and job names branch protection requires. |
| `.github/workflows/` | `checks.yml` (`./check.sh --quick`) on every pull request, the required check on `staging`, and on each push to `staging`. On the pull request from `staging` into `main` also, unfiltered and required there: `ci.yml` (build and test the engine), `web.yml` (the viewer: lint, types, tests, both builds, browser tests, then Probe's CLI on the built viewer at `--fail-on AAA` through `.github/scripts/self-audit.sh`) and `deploy-checks.yml`. On a pull request into `staging` each also runs, under a name ending "(staging)" and not required, when the PR changes its paths: `ci.yml` for `service/`, `probes/`, `content/`, `schema/`, `web/fixtures/` or itself; `web.yml` for `web/package.json`, `web/package-lock.json`, `service/src/main/`, `service/pom.xml`, `probes/`, `content/`, `schema/`, `.github/scripts/` or itself (ENGINEERING.md §1). Actions are pinned by SHA; keep it that way (`check-repo.mjs` fails otherwise). |
| `.github/pull_request_template.md` | The PR description, ending with ENGINEERING.md's definition of done (`check-repo.mjs` keeps the two the same). |
| `.github/dependabot.yml` | Weekly updates for Maven, npm (`/web`), the Docker base images and the pinned actions. |
| `Dockerfile`, `.dockerignore` | The hosted scanner's one image (build from the repo root): the jar, Playwright's Linux driver unpacked, Chromium's headless shell, Smokescreen built from a pinned commit, a non-root user, tini. Base images pinned by digest. `.dockerignore` is an allow-list: a new file the image needs must be added there. |
| `deploy/container/` | What the image runs: `entrypoint.sh` (`api` or `worker`; the worker checks the sandbox can start, starts the egress proxy, waits for it, then the worker) and `egress-proxy.flags` (Smokescreen's flags: the deny ranges, kept in step with `UrlGuard`'s). |
| `deploy/local/` | The local proof: `compose.yaml` (Postgres, API, worker, and the stand-ins), `prove.sh` (every check; `--break-proxy` is its red check), `proof/ProofLab.java` (attacker site, trap, DNS server we control; single-file Java, not part of Probe). |
| `deploy/gcp/` | Numbered bash scripts that deploy to Google Cloud, each idempotent and reading `config.sh`; `teardown.sh`. Not run by CI. `deploy/README.md` explains each step, costs, the sandbox and X-Forwarded-For checks, rollback and Vercel. |
| `reports/`, `research_notes/` | Research input. Not built, not shipped. |

`probes/` sits outside `service/` on purpose: `pom.xml` copies it into the jar under `probes/`,
so the JS and its self-test ship with the engine and load from the classpath. `content/` is
packaged the same way (under `content/`): it is data written for people, which a content editor
can change and review without touching Java, and which the viewer could read too.

## Java packages (`service/src/main/java/dev/probe/`)

| Package | Holds | Example |
|---|---|---|
| `dev.probe` | The Spring Boot entry point only | `ProbeApplication` |
| `cli` | Argument parsing, exit codes, stdout/stderr, subcommands. Only without a profile (`@Profile("!api & !worker")`) | `ProbeCli`, `SummaryCommand` |
| `browser` | The only code that starts Playwright, settling a loaded page (scroll reveals, animations) before anything measures it, and the evidence screenshot with element boxes after it is measured. Page work that belongs to no probe. The hosted scan: `withPage(url, limit, gate, progress, work)` with a hard deadline that kills only its own driver and browser (`Watchdog`), every request checked by a `RequestGate` (`RequestFilter`: driver-side fetch with each redirect hop checked, WebSockets, blocked service workers, size and redirect limits, dialogs, popups). `browser` never imports `guard`: the worker passes the gate in. Every browser it launches uses `PageLoader.Browsing`: the egress proxy (`probe.browser.proxy`, the driver's fetches too) and Chromium's sandbox (`probe.browser.sandbox`); a refusal by the proxy (`X-Smokescreen-Error`) fails the page as a blocked address. Its JS sits next to it in `src/main/resources/dev/probe/browser/` and runs in the page's own world (`page.evaluate`): settling, evidence boxes, and the bot check, which reads the page's own globals. None of it judges the page against a rule | `PageLoader.withPage`, `PageSettler.settle`, `PageEvidence.capture`, `Watchdog`, `RequestGate`, `RequestFilter` |
| `guard` | The hosted scanner's URL rules, in one class: http(s), ports 80/443, the resolved address never in a special-purpose range (IPv4 inside IPv6 unwrapped), odd address spellings and `localhost` refused by name. Used for the submitted URL, each browser request and each connected address | `UrlGuard.check`, `checkRequest`, `checkConnection`, `normalForm`, `normalise` |
| `pages` | Which other pages a multi-page check scans: picking them from a site's list of addresses (its sitemap, or its menu, which `probes.pages.SitePagesProbe` reads), one per section, the shallowest first. Plain logic: no network, no database, no profile | `PagePicker.pick` |
| `jobs` | All SQL (hand-written, `JdbcClient`): the `audits` table (the API's inserts, cache, queue length and reads; the worker's queue: claim with `FOR UPDATE SKIP LOCKED` under the global cap, lease, retry, dead letter), the `checks` table (a submission of more than one page: its first page queued with it, the others queued by that page's worker in the transaction that stores its result, each counted against the site's and everyone's limits), the `rate_limits` table and the `worker_launches` table (whether starting one more worker would help). The `WorkerLauncher` interface. The production database connections (profile prod: Neon's pooled URL with TLS checked, Flyway on the direct endpoint) | `AuditJobs`, `Checks`, `RateLimits`, `WorkerLaunches`, `FailureCode`, `WorkerLauncher`, `ProdDatabase` |
| `api` | Profile `api`: the HTTP API (FRONTEND-PLAN.md §5 contract), its error bodies, CORS, the limits (per client, per site, per day) and who the client is (`X-Forwarded-For` trust), the bot check (Cloudflare Turnstile), the request size cap and headers, the launchers: one that only logs, and in profile prod one that starts the Cloud Run Job (`jobs.run`, metadata-server token, `java.net.http`) | `AuditController`, `ApiErrors`, `CorsConfig`, `RateLimiter`, `BotCheck`, `RequestShield`, `ClientAddress`, `CloudRunJobLauncher` |
| `worker` | Profile `worker`: claims audits and runs `PageAudit` on them under the per-process browser cap, with the browser gate built from the guard (`AuditWorker.gate`); for a check's first page, also reads the site's other pages from it and picks, guards and queues them (`CheckPages`); drains then exits (`WorkerRunner`, one thread per allowed browser), or in profile `local` drains in the API's process (`InProcessWorkerLauncher`) | `AuditWorker` |
| `probes` | Loading probe JS, and running it in Probe's own JavaScript world in each frame (a Chromium isolated world over CDP: the page's DOM, but globals and built-ins the page's scripts can't reach). Every probe and axe-core run there, never through `page.evaluate` | `ProbeScripts`, `ProbeWorld` |
| `probes.<name>` | One probe's Java side: calling its JS, measuring, its result types and enums | `probes.contrast.*`, `probes.axe.*`, `probes.interaction.*` (the keyboard walk: real Tab presses, each stop photographed with focus and without, `FocusChange`; and form fields' labels against their names), `probes.pages.SitePagesProbe` (judges nothing: a site's other pages, from its sitemap, fetched by the page so the scanner's request checks see each fetch, and its menus, for a multi-page check) |
| `colour` | Colour types and arithmetic with no WCAG text rules: sRGB curve, OKLCH, luminance, ratio | `Rgba`, `Oklch`, `Srgb`, `Contrast` |
| `fixes` | Turning a failure into a computed fix | `ColourFix` |
| `summary` | Reading a results folder of per-page reports and rendering the Markdown job summary; which findings fail a job; reading `probe-decisions.json` and applying it (a finding's key and fingerprint, as the viewer computes them) | `ResultsFolder`, `MarkdownSummary`, `FailOn`, `DecisionsFile`, `FindingKey`, `PageDecisions` |
| `audit` | Classifying measurements into failed / needs a human / exempt / not tested, verifying fixes, fix groups ("what to fix first"), rule explanations (`about`) and WCAG coverage from `content/`, and the report JSON shape. `PageAudit` runs everything on one page | `PageAudit`, `ContrastAudit`, `AxeAudit`, `InteractionAudit` (Probe's keyboard and voice rules), `FixGroups`, `RuleContent`, `CoverageMap`, `AuditReport` |

Resources: `service/src/main/resources/` holds `application.properties` (settings such as
`probe.timeout`; with no profile it switches the web server and the database off for the CLI),
`application-api.properties` and `application-worker.properties` (each profile turns its parts
back on; profile `local` is a group of both), `application-prod.properties` (added to api or
worker on Cloud Run: Neon, `trusted-proxy-hops=1`, the job to launch, proxy required, sandbox on;
its last two sections apply only with api or only with worker), `db/migration/V<n>__*.sql` (Flyway; never edit one
that has run, add the next number) and `logback-spring.xml` (logs go to stderr; stdout is only
the JSON report). `service/README.md` says how to run the scanner locally.

## Import direction

Allowed today (arrows mean "may import"):

```
cli ──► summary ──► audit (report types only)
 │
cli ──► audit ──► fixes ──────────────► colour
 │        │                               ▲
 │        ├──► probes.<name> ─────────────┘
 │        │         └──► probes
 │        └──► browser               (PageLoader's constants, PageSettler, PageEvidence)
 └──► browser

api ────► guard, jobs                (never browser, audit, worker or Playwright)
worker ─► guard, jobs, audit, browser
```

Rules (`service/src/test/java/dev/probe/PackageRulesTest.java` checks each one from the source's
imports; change a rule here and there together):
- `api` must not import Playwright or the engine (HANDOFF §5: "The app never imports
  Playwright. The only coupling is the HTTP contract"). It reaches the worker only through
  `jobs.WorkerLauncher`.
- `jobs`, `guard` and `pages` import nothing else from `dev.probe`. SQL lives only in `jobs`.
- Nothing imports `api` or `worker`; `cli`, `api` and `worker` are the outer layers, side by side.
- Every bean in `api`, `jobs`, `guard` and `worker` carries a `@Profile`, so the CLI (no profile)
  starts exactly as before: no web server, no database.
- `colour` imports nothing from `dev.probe`. It is the bottom layer: anything about colours
  that is not a WCAG rule about text belongs there.
- `browser` and `probes` import nothing else from `dev.probe`; `probes.<name>` may import
  `probes` and `colour`.
- `summary` must not import `browser`, so a browser record that ends up in the report is
  copied into `AuditReport` (`Settled`, `Box`) rather than used directly.
- Nothing imports `cli`. It is the outermost layer.
- `summary` reads finished reports; it must not import `browser`, `probes` or `fixes`. That is
  why `AuditReport.Settled` copies `PageSettler.Settled`.
- `audit` is the only package that combines probes, fixes and the browser.
- `fixes` must not import `probes.<name>`. If a fix needs something a probe has, it is
  probably colour maths: move it down into `colour`.
- No cycles. If two packages need the same type, move it down, don't import upward.

## Tests (`service/src/test/`)

- Tests mirror the main package: `cli/ProbeCliTest` tests `cli/ProbeCli`.
- Tests that start a JVM or the whole app sit in `dev.probe` (`ProbeApplicationTest`,
  `ProbeTimeoutTest`, `LoggingTest`, and the scanner's `ScanApiTest` over HTTP in profile local,
  `AuditQueueTest` for the queue, worker, caps and timeout, `RateLimitTest` for the rate limit,
  queue cap and request shield, `DailyLimitsTest` for the per-site and daily limits, `BotCheckTest`
  for the Turnstile check (against a stand-in for Cloudflare), `BrowserRequestsTest` for every request a scanned page makes (and the egress
  proxy's refusal), `ScanLimitsTest` for timeouts, redirects, sizes, downloads, dialogs and
  popups, `ProdProfileTest` for profiles api and prod against a Postgres that speaks TLS,
  `StillQueuedTest` for a poll of a long-queued audit asking the launcher again).
- `api/CloudRunJobLauncherTest` runs the production launcher against a local stand-in for the
  metadata server and the Cloud Run Admin API, on the shared Postgres.
- The container, the proxy and Cloud Run's shape are not tested by Maven: `deploy/local/prove.sh`
  is their test (Docker). Run it after changing the Dockerfile, `deploy/container/`, the proxy
  settings in `browser`, or Playwright's version.
- The scanner's tests need Docker: `ScannerTestSupport` starts one Postgres (Testcontainers) for
  the run, and its `LetThePageServerThrough` puts `PageServerGuard` (the test seam: lets exactly
  `PageServer`, fixture pages over HTTP on 127.0.0.1, through the URL guard) in place of the real
  guard. `PrivateServer` stands in for an internal service and records every request; assert it
  saw none. Clear the `audits` (and `rate_limits`) table in `@BeforeEach`; the database is shared
  between test classes. Never add an allow-list or switch to the production `UrlGuard`.
- Fixture pages go in `src/test/resources/pages/<topic>.html`. Cases are declared in the HTML
  with `data-case="name"` and `data-expect-*` attributes, read by `FixtureCases`. Each test
  lists the keys it reads (`expectOnly`); a new key must be added to that list or the case fails.
- `probes/contrast/FixtureCases` is test code shared by several packages. Reuse it; don't copy it.

## Adding things

- **A probe:** `probes/<name>.js` + `probes/selftest/<name>.html` + `dev.probe.probes.<name>` +
  a test that loads the self-test page (`ContrastSelfTestTest`, `AxeProbeTest`, or the `audit`
  package's `<Name>AuditTest`, as the existing probes do), all in one change. No probe without
  its self-test case. Its Java side runs the JS with `ProbeWorld`, and `pages/tamper.html` gets
  a fake for its key (`PageAuditTamperTest` then checks what it finds there).
- **A report field:** add it to the record in `audit/AuditReport.java`, document it with
  `@param`, and assert it in `audit/ContrastAuditTest`. Add it to `schema/report.schema.json`
  in the same change, with a `description` and in `required` (`ReportSchemaTest` fails
  otherwise), then regenerate `web/fixtures/`. A change that would break a reader (rename,
  removal, new type) also raises `AuditReport.SCHEMA_VERSION` and the schema's
  `schemaVersion` const, and `web/src/lib/report.ts` (`SUPPORTED_SCHEMA_VERSION`, which the type
  check ties to the const). Then run `npm run typecheck` in `web/`: the viewer's types come from
  the schema. Never add a score, badge or the words "compliant" / "passes WCAG"
  (`neverClaimsCompliance` guards the engine; `web/tests/unit/wording.test.ts` the viewer).
- **An axe-core upgrade or a new Probe rule:** write its entry in `content/rules.json`
  (`RuleContentTest` lists what is missing). A rule that newly checks a criterion marked
  `not-checked` in `content/wcag.json` needs that status raised, with a new note
  (`CoverageMapTest` fails until it is). Mark `checked` only when automation covers most of
  the criterion; when in doubt, `partly-checked`.
- **Something the viewer shows:** wording in `web/src/lib/words.ts`, logic in `web/src/lib/`
  with a Vitest test, the component in `web/src/components/`. Text colours at least 7:1; the
  viewer's own Probe run in `web.yml` fails otherwise.
- **Anything about decisions:** the rules live in `summary.PageDecisions` (Java) only; the
  website's copy (`web/src/lib/decisions.ts`) went with the report viewer in f0fd7ad. Same page
  only, same fingerprint only, only false-positive / not-applicable dismiss a failure, nothing
  hidden. A change to the key, the fingerprint or the file shape goes into the shared files
  under `schema/` first (`FindingKeyTest` still checks the key against `web/fixtures/`).
- **A setting:** `application.properties` with a `probe.` prefix, read with `@Value`.
- **A column or table:** a new `db/migration/V<n+1>__<what>.sql`, the SQL in `jobs.AuditJobs`,
  and a test in `AuditQueueTest` or `ScanApiTest`.
- **An API field or error code:** FRONTEND-PLAN.md §5 is the contract the viewer builds to;
  change it there first, then `api.AuditController` / `api.ApiErrors` and `ScanApiTest`
  (`aQueuedAuditHasEveryFieldOfTheContract` lists the fields).

## Commands (from `service/`, with `JAVA_HOME` pointing at JDK 25)

| Check | Command |
|---|---|
| Typecheck + lint | `./mvnw -B compile test-compile` (javac `-Xlint:all -Werror`) |
| Tests (Docker must be running, for Postgres) | `./mvnw -B test` |
| Scanner locally (API and worker in one process) | see `service/README.md` |
| Full build | `./mvnw -B clean verify` |
| Regenerate `web/fixtures/` | `./mvnw -B -q test -Dtest=ReportSchemaTest -Dprobe.writeFixtures=true` |
| Chromium (once) | `./mvnw -B -q compile exec:java -Dexec.mainClass=com.microsoft.playwright.CLI -Dexec.args="install chromium"` (CI adds `--with-deps`) |
| The production image, proved locally (from the repo root; Docker) | `deploy/local/prove.sh` (and `deploy/local/prove.sh --break-proxy`, which must fail) |

## Commands for the viewer (from `web/`, Node 22+)

| Check | Command |
|---|---|
| Install | `npm ci` |
| Lint | `npm run lint` |
| Typecheck (generates types from the schema first) | `npm run typecheck` |
| Unit tests | `npm test` |
| Build (static site into `out/`) | `npm run build` |
| Browser tests (after `npm run build` and `npm run build:scan`; `npx playwright install chromium` once) | `CI=1 npm run test:e2e` (CI=1: its own servers, not another checkout's) |
| Every check in the repo (from the root) | `./check.sh` (`--quick`, `--changed`, `--list`; ENGINEERING.md) |
| Serve the build | `npm run serve` (http://127.0.0.1:3000) |
| Probe on the viewer | serve the build, then `java -jar ../service/target/probe-service-*.jar http://127.0.0.1:3000/example/ --screenshot x.jpg` |
