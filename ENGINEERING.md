# Engineering at Probe (WCAG Checker)

How every change here is planned, built, checked, reviewed and merged, and what the code must
look like. Agents and people follow it the same way. `AGENTS.md` imports it, and `CLAUDE.md`
imports `AGENTS.md`. `./check.sh repo` fails if a repo path (written from the root), an
`npm run` script, a `./check.sh` area or a repo skill named here stops existing; class names and
commands with arguments are checked by review, so keep them exact.

Where the rest lives: `HANDOFF.md` is the brief (product, security and wording decisions; it wins
on those); `.claude/skills/project-structure/SKILL.md` says where each file goes and which Java
package may import which; `web/STANDARDS.md` is the website's detailed standard and which check
enforces each rule; `service/README.md`, `web/README.md` and `deploy/README.md` say how to run
each part. This file doesn't repeat them: it says when to read them.

## 1. Project at a glance

Probe measures web pages against WCAG 2.2 at A, AA and AAA in a real Chromium, with computed,
re-measured fixes for contrast. Its own website must pass its own audit at AAA (HANDOFF.md §2).

| Part | Stack | Folder |
|---|---|---|
| Engine, CLI, hosted API and worker | Java 25, Spring Boot 4, Maven wrapper, Playwright for Java, Postgres (`JdbcClient`, Flyway) | `service/` |
| Probes injected into scanned pages | Plain JS, no build step; vendored axe-core 4.14.1 | `probes/`, `probes/vendor/` |
| Report and decisions contracts | JSON Schema 2020-12 | `schema/` |
| Probe's own words (rule texts, WCAG 2.2 coverage) | JSON, packaged into the jar | `content/` |
| Website (www.wcagchecker.dev) | Next.js 16 static export, React 19, strict TypeScript, plain CSS on tokens | `web/` |
| Deploy | Bash (GCP Cloud Run), a Python cost-stop function, Vercel config | `deploy/`, `Dockerfile` |
| CI | GitHub Actions | `.github/workflows/` |

**Commands.** Node 22+, JDK 25, Docker running for the service's tests, Python 3 for `deploy/`.
The Maven wrapper uses `JAVA_HOME`, not `java` on PATH: point it at JDK 25 (`check.sh` does that
for its own run when JDK 25 is first on PATH). Run one `web-build` or `audit` per machine at a
time: they use fixed ports 3100, 3101, 3199, 8000 and 8001.

| What | Command |
|---|---|
| Every check CI runs, across all its workflows (root) | `./check.sh` (`./check.sh --list` says what each area runs) |
| Only what this branch touches (root; its "Note:" lines say what else to run) | `./check.sh --changed` |
| Fast loop: the Java compile, no site build, no jar, no Docker (root; 30s on a warm machine) | `./check.sh --quick` |
| Website: install, develop, all fast checks (from `web/`) | `npm ci`, `npm run dev`, `npm run check` |
| Website: builds, browser tests (from `web/`) | `npm run build`, `npm run build:scan`, `CI=1 npx playwright test` |
| Website: every page at 400% zoom, with large text and by keyboard (from `web/`, after both builds) | `npm run test:every-page` |
| Website: one unit test, one browser spec (from `web/`) | `npx vitest run tests/unit/colour.test.ts`, `CI=1 npx playwright test tests/e2e/faq.spec.ts` |
| Engine: compile (the Java lint), test, jar (from `service/`) | `./mvnw -B compile test-compile`, `./mvnw -B test`, `./mvnw -B verify` |
| Engine: one test class or method (from `service/`) | `./mvnw -B test -Dtest=ContrastMathTest` (or `-Dtest=ContrastMathTest#name`) |
| Scan a page with this checkout (root, after a build) | `java -jar service/target/probe-service-*.jar <url> --screenshot x.jpg > report.json` |
| The production image, proved locally (root) | `deploy/local/prove.sh` (Docker) |

**Git hooks** (installed by `npm ci` in `web/`, through husky): before a commit, Prettier,
ESLint and Stylelint on the staged `web/` files (`web/.husky/pre-commit`); before a push,
`npm run check` (`web/.husky/pre-push`). They cover `web/` only, so a Java, probe or deploy
change still needs `./check.sh --changed`. Never skip one with `--no-verify`.

**What deploys where.**

| Branch | What happens |
|---|---|
| `main`, the big merge from `staging` touching `web/` | Vercel builds `web/` and deploys www.wcagchecker.dev (Vercel's production branch is `main`; `web/vercel.json` skips the build when `web/` didn't change). |
| `main`, engine change | Nothing deploys. The API (`probe-api`) and worker (`probe-worker`) on Cloud Run run the image last pushed by hand: the `release-scanner` skill and `deploy/README.md`. |
| `staging` (the default branch), feature branches, PRs | CI only. Vercel skips preview builds. |

**What CI runs.** On every PR, into `staging` or `main`, and on every push to `staging` (each
merge): `checks.yml`, `./check.sh --quick` (about a minute on GitHub, 20 to 30 seconds on a warm
machine: repo, deploy, `npm run check`, the engine's compile). On the PR into `main` also:
`ci.yml` (every Java test), `web.yml` (both builds, the browser tests, Probe's AAA scan of the
site) and `deploy-checks.yml`, unfiltered; they run side by side, and `web.yml` is the long one
(12 to 25 minutes). On a PR into `staging`, `ci.yml` runs too when it changes the engine
(`service/`, `probes/`, `content/`, `schema/`, `web/fixtures/`, or the workflow itself), and
`web.yml` when it changes the site's dependencies (`web/package.json`, `web/package-lock.json`),
the engine's code or the audit. There they run under names ending "(staging)", so a skipped one
can never count for `main`'s required checks: not required, but wait for them (§3). A PR into
`staging` that changes `web/` also gets `.github/workflows/every-page.yml` (about five minutes):
every page at 400% and 200% zoom, with very large text on a small phone, with text spaced out, and
from end to end with the keyboard; not required either, and wait for it too. No workflow deploys anything. Any of them can be run by hand on any branch
from the repository's Actions tab ("Run workflow"). The repository is public, so Actions minutes
cost nothing; the split is for waiting time.

## 2. Workflow for every change

**Before**
- Read this file, then the code you will touch and every caller of it (`rg -n "Name\b" service/src web/src probes`).
- Write a plan for anything bigger than a one-file fix: what changes, which files, which tests
  prove it, what could break. Ask Jordan before assuming anything material (HANDOFF.md §1).
- Look for the existing helper or component first: the `reuse-first` skill for helpers,
  `web/STANDARDS.md` "Components" and `web/src/components/ui/` for markup.
- Work on a branch from `staging` in its own worktree
  (`git fetch origin && git worktree add ../wt-<topic> -b feature/<topic> origin/staging`): other
  sessions may be using the main checkout.

**During**
- Small commits that each do one thing and pass the checks. Follow the patterns around you;
  never mix an unrelated tidy-up into a change.
- Logic goes where it can be unit tested: Java in its package (project-structure skill), web
  logic in `web/src/lib/`, wording in `web/src/lib/words.ts`, never in a component.
- Write code containing backslashes or regexes with the file-editing tools, never through a
  shell heredoc or `node -e` (HANDOFF.md §14: escaping silently changes what lands).

**Self-check loop** (after each step, before the next)
1. Re-read your own diff as a hostile reviewer: what breaks, for whom, and what did you assume
   without checking?
2. Walk the edges: empty, loading, error, very long text or URL, slow network, a phone at 390px
   and 320px, no JavaScript, reduced motion, forced colours, the hosted scan switched off
   (`out/`) and on (`out-scan/`), a page that times out, blocks the scanner or redirects.
3. Fix what you found, then check again. Stop when a pass finds nothing.

**Verify**
- Run `./check.sh --changed` (or `./check.sh` for anything cross-cutting) after the final edit,
  not before it.
- Use the change for real: run the CLI on a page, or build and open the site (the
  `verify-web-change` skill). Tests passing is not the same as seeing it work.
- Every guard and test you write: break the thing it guards and watch it fail first, then fix.
- Every bug fix gets a regression test that fails without the fix.
- UI changes get the keyboard and accessibility-tree checks in §6.

**Done means** checks green, the behaviour seen working, accessibility checked, docs updated
where behaviour changed, and anything not done or not verified written in the PR (§11).

## 3. Pull requests and merging

- **The flow: feature branch → `staging` → `main`.** `staging` is the default branch, where all
  work lands. Each piece of work is a branch from `staging` and a PR back into it; its required
  check is the quick one, so it merges in minutes. When Jordan is happy with what is on
  `staging`, one PR from `staging` into `main` runs the full CI once, and its merge is the
  release (the site deploys from `main`). Never open a feature PR into `main`.
- **Branches:** `feature/<topic>`, `fix/<topic>`, `chore/<topic>`, `test/<topic>`, from
  `staging` (Dependabot names its own `dependabot/…`). A branch is deleted when its PR merges
  (the repository setting); `staging` and `main` are protected, so they are never deleted and
  never pushed to directly.
- **Protection.** `staging`: changes only by PR, "Quick checks (./check.sh --quick)" must pass,
  every review conversation must be resolved, admins included; it need not be up to date.
  `main`: changes only by PR, that check plus "Build and test", "Build, test and audit the viewer"
  and "Cost stop tests and deploy scripts" must pass, the branch must be up to date with `main`,
  and every review conversation must be resolved. Admins are held to it too. The workflows and
  `.github/checks/check-repo.mjs` name these jobs; rename one only together with the rule.
- **Commits:** plain English, "Area: what changed and why it matters" (or a plain sentence),
  about 70 characters and never over 90, no `feat:`-style prefixes (see `git log --oneline`;
  Dependabot's `deps:` and `ci:` are the one exception). The body says why, wrapped, as bullets
  if several. Agents end with the `Co-Authored-By:` trailer their harness gives.
- **A PR into `staging` that changes the engine or a dependency** also gets `ci.yml` or
  `web.yml` (§1). GitHub doesn't require them there, so it would let the PR merge while they
  run: don't. Wait until they're green. This matters most for Dependabot, whose PRs run no local
  checks: read its changelog too. A Playwright update changes the Chromium that measures
  contrast, so a moved measurement there is a finding. A pip or Docker update gets neither
  workflow. `./check.sh deploy` tests the cost stop's logic with its Google libraries stubbed
  and checks the pins are exact, but installs nothing, so for a pip update also install the pins
  together in a fresh venv, run `pip check`, and import `main` with them, from the root:
  `python -m venv /tmp/cs`, `/tmp/cs/bin/pip install -r deploy/gcp/cost-stop/requirements.txt`,
  `/tmp/cs/bin/pip check`, then `(cd deploy/gcp/cost-stop && /tmp/cs/bin/python -c "import main")`
  (on Windows, `Scripts/` for `bin/`). `deploy/local/prove.sh` covers a Docker update.
- **Batch pushes.** Commit locally, push and open the PR when the piece of work is done or
  Jordan says so: every push to a PR runs its checks again.
- **The PR description** is `.github/pull_request_template.md`: what and why, how it was tested
  (commands and counts, the red check), screenshots for UI, the accessibility checks done,
  risks, and the definition of done ticked honestly.
- **Before opening:** run the review skills in §10 on the diff (`code-review` or
  `code-review-and-quality`; `security-review` for anything touching `api`, `guard`, `jobs`,
  `worker`, `browser`, `deploy/` or the Dockerfile; `accessibility-review` for UI) and fix what
  is real.
- **Merging:** every required check is green; every review comment (CodeRabbit's too) is
  answered or fixed. A feature PR into `staging` merges when its work is done and checked; the
  PR from `staging` into `main` merges only when Jordan says so. Merge commits only (the
  repository allows nothing else): squashing `staging` into `main` would leave the two branches
  with different histories and the next release in conflict.
- **Before merging into `staging`:** read every CodeRabbit comment and fix or answer it. If
  CodeRabbit says "Review limit reached" (about one review an hour), run `code-review` yourself
  and say so in the PR.
- **The PR into `main`** is the `release-to-main` skill. It brings `main`'s last merge back into
  `staging`, runs `./check.sh` on an up-to-date `staging` (all areas), and looks at the site built
  from it, so the full CI confirms a result rather than giving the first one. It also writes the
  release PR's body, and reviews the whole release (`pr-review-toolkit:review-pr`, or
  `code-review` against `origin/main`).
- **After the merge into `main`:** for `web/`, open www.wcagchecker.dev in a browser (curl gets
  Vercel's 429 bot challenge) and check the change live. For the engine, nothing is live until
  the `release-scanner` skill has run; say so in the PR.

## 4. Code standards

**Everywhere**
- Comments explain why: the decision, the date, the incident that taught it. Not what the next
  line does.
- No dead code, no commented-out code, no unused exports. No TODO without a PR or issue behind it.
- No secrets, tokens, real database URLs or personal data in code, tests, fixtures, logs or
  commit messages (§8).
- Never claim conformance: no "compliant", "passes WCAG", score or badge, in code, reports or
  the site (HANDOFF.md §10; `neverClaimsCompliance` and `web/tests/unit/wording.test.ts`).
- Never switch a check off to get a pass. A rule wrong for the whole project changes once, in
  its config, with the reason beside it.
- Shell scripts (and the husky hooks) pass shellcheck, set up in `.shellcheckrc`, in
  `./check.sh repo`. A `# shellcheck disable=SC…` is for a pattern that is meant, with the reason
  on the same line (`./check.sh repo` refuses one without). The workflows pass
  actionlint, which also runs shellcheck on each `run:` script. The cost stop's Python passes
  ruff's lint and format check (`deploy/gcp/cost-stop/ruff.toml`) in `./check.sh deploy`.

**Java (`service/`)**
- Packages and import directions are in the project-structure skill: `api` never imports
  Playwright or the engine; SQL lives only in `jobs`; `colour` imports nothing; no cycles.
  `PackageRulesTest` fails on an import that breaks them. A new rule goes into the skill and that
  test together.
- Every bean in `api`, `jobs`, `guard`, `worker` carries `@Profile`, so the CLI starts with no
  web server and no database.
- As the code already does: records for data, constructor injection (no field injection),
  package-private classes unless another package needs them, exceptions as nested `static final`
  classes. A catch-all either fails closed or logs and says why in a comment.
- API errors have one shape, `{"error": code, "message": sentence}`, built in
  `service/src/main/java/dev/probe/api/ApiErrors.java`. A new code goes into the contract
  (`FRONTEND-PLAN.md` §5) first, then `ApiErrors` and `ScanApiTest`.
- Settings are `probe.*` in `service/src/main/resources/application.properties`, read with `@Value`.
- Migrations are append-only: a new `V<n+1>__<what>.sql`, never an edit to one that has run.
- stdout carries only the JSON report; logs go to stderr (`logback-spring.xml`). CLI exit codes
  are a contract (docs/cli.md).
- javac runs `-Xlint:all -Werror`: a warning is a failed build. There is no Java formatter;
  match the surrounding code.
- A report field changes the schema, the fixtures and the website together (project-structure
  skill, "Adding things").

**Probes (`probes/`)**
- One file per probe, a function expression returning an API object, no build step. ESLint
  (`probes/eslint.config.mjs`) and Prettier (`probes/prettier.config.mjs`) check them, with
  the website's tools, in `./check.sh web`.
- No probe without its self-test page in `probes/selftest/` and a test that loads it
  (`ContrastSelfTestTest`, `AxeProbeTest`, or the `audit` package's `<Name>AuditTest`).
- Never paste a helper into another probe: helpers two probes need live in `probes/shared.js`,
  which every probe gets as its argument (reuse-first skill, "Probe JS").
- Measure from pixels and computed style, never regexes over stylesheets (HANDOFF.md §7). Never
  work around a product bug inside a probe.
- Probe JS and axe-core run in Probe's own world, through
  `service/src/main/java/dev/probe/probes/ProbeWorld.java`, never `page.evaluate`: in the page's
  world its scripts can replace a probe, or the built-ins it calls, and lie (`PageAuditTamperTest`).
- `probes/vendor/` is byte for byte with its licence and a pinned SHA-512, checked each time
  the file loads (`ProbeScripts.vendored`; axe's pin is `AxeProbe.AXE_SHA512`). An axe-core
  upgrade is a deliberate change: new `content/rules.json` entries, then a baseline reset.

**Website (`web/`)**: `web/STANDARDS.md` in full. In short: strict TypeScript, no `any`; client
components only where the browser is needed; derive values during render rather than syncing
state in effects; keys from data; tokens only (`web/src/app/tokens.css` is the one file with raw
values); one component per idea, the primitives in `web/src/components/ui/`; no inline style
except run-time values; no boolean props that switch layouts. The API client
(`web/src/lib/scan-api.ts`) turns every answer into a result value; components show a problem
in words (`ScanProblemAlert`, `Unavailable`) and never let one throw.

## 5. Semantic HTML

- Landmarks: one `header` (banner), `nav` with an `aria-label` when there is more than one,
  one `main id="main"`, one `footer`. The skip link in `web/src/app/layout.tsx`
  (`components/SkipLink.tsx`) is the first focusable thing on every page. It takes focus to the
  page's `h1`, so nothing in `main` before the `h1` may take focus. Without JavaScript it lands on
  `main`.
- One `h1` per page; headings in order, no level skipped. A `section` has a heading.
- `button` for actions, `a href` for going somewhere (`Button` and `ButtonLink`). Never a click
  handler on a `div` or `span`; ESLint's jsx-a11y strict set refuses it.
- A link to a place on a page (`/#scan-url`, the footer's `/#…` links) must move focus to its
  target, not only scroll there. Write links with `SiteLink` or `ButtonLink`
  (`web/src/components/ui/SiteLink.tsx`): an href with a `#` is a plain `<a>`, which the browser
  follows itself, moving the focus starting point; `next/link` only scrolls (`usesClientNavigation`
  in `web/src/lib/links.ts`). From another page it loads the page afresh. A report's own links to
  its parts (`#finding-…`, `#coverage-heading`) focus their heading as the view opens.
  `web/tests/e2e/fragment-links.spec.ts` checks where the next Tab goes.
- Real lists (`ul`, `ol`), tables with `caption` and `scope`, `details`/`summary` or a
  disclosure button with `aria-expanded` and `aria-controls`, `dialog` for dialogs.
- Every input has a visible `label` tied with `htmlFor`; hints and errors tied with
  `aria-describedby`, errors marked `aria-invalid` (the scan box, `web/src/components/ScanBox.tsx`,
  is the pattern). Related controls sit in a `fieldset` with a `legend` (the filter form in
  `web/src/components/Coverage.tsx`).
- ARIA only where HTML has no element for the job, and never a role the element already has.

## 6. Accessibility

The minimum anywhere is WCAG 2.2 AA. The website's bar is **AAA**: text at least 7:1, large
text and UI boundaries at least 4.5:1 and 3:1, targets at least 44 by 44 CSS pixels (`--target`;
52px on a phone), a 3px focus ring with a 2px gap. Probe's own scan in `web.yml` fails the build
otherwise.

**Keyboard.** Everything works with Tab, Shift+Tab, Enter, Space, Escape and the arrow keys
where a widget needs them. Order follows the page. No traps. Focus is always visible and never
under the sticky header. When the thing with focus disappears, focus moves somewhere sensible
(the narrow menu returns focus to its button on Escape). A link that only changes the query
(`?tab=…`) is handled in the page: focus stays on the link (the report tabs,
`web/src/components/ReportTabs.tsx`) or, when the link goes with its view, moves to the new
view's heading (`web/src/components/ViewLink.tsx`, for the counts;
`web/tests/e2e/count-links.spec.ts`). Never a plain `<a href="?…">` that reloads the page and
drops focus to the top. A dialog (the site has none today) traps focus while open and restores it on close.

**Screen readers.** Every control has an accessible name that contains its visible label
(2.5.3). Images have meaningful alt text, decorative ones `alt=""`. Async results are announced:
`role="status"` for copy confirmations and filter counts, `role="alert"` for the scan box's
problems, `aria-live="polite"` for scan progress (`web/src/components/ScanPage.tsx`).

**Visual.** Never colour alone: states have words or shapes too (`StateTag`, `LevelTag`). Works
at 200% zoom and at 320px wide with no sideways scrolling. Motion stops under
`prefers-reduced-motion`; forced-colours mode keeps every boundary, fill, icon and state visible:
a background that carries meaning is drawn in system colours (`CanvasText`, `Canvas`) with
`forced-color-adjust: none`, and kinds told apart by colour are told apart by shape there (the
coverage's solid, striped and empty). `web/tests/e2e/states.spec.ts` checks the report tabs, the
overview's squares and grid, the coverage tiles and keys, the accordion's plus and the menu icon
from the drawn pixels, in a light and a dark theme.
The site is light only: it sets `color-scheme: light`, so a dark system theme changes nothing.

**Testing.** Automated checks are the floor, not proof. The floor is jsx-a11y strict, the
Playwright specs (targets, focus, reflow, keyboard, menu) and Probe's AAA self-audit of every
page in `.github/scripts/self-audit-urls.txt`. On top of it, an agent changing UI does the
keyboard sweep and reads the accessibility tree (`verify-web-change` skill). Before a release
that adds or reworks a control, form, dialog or live update, a person runs these:

*VoiceOver (macOS, Safari; VO = Control+Option)*
1. Cmd+F5 to start VoiceOver. Open the page. VO+U, Landmarks: banner, navigation, main,
   content info, nothing unnamed or doubled. VO+U, Headings: one level 1, levels in order.
2. Tab once: "Skip to main content, link". Enter: VoiceOver reads the page's heading, level 1.
3. Landing page, with the hosted scan on (the live site, or `out-scan/` with `npm run mock-api`):
   Tab to the scan address field. It reads its label and hint. Submit it empty
   or with "not a url": the problem is read out at once, and the field says "invalid data".
4. An example report (`/example/`): Tab to the "In this report" links; the current one says
   "current page". Change a filter: the new count is read without moving focus. Press a Copy
   button: "Copied" is read.
5. Narrow window (or iOS: VoiceOver on, swipe through): the Menu button says "collapsed", then
   "expanded"; Escape closes it and focus is back on the button.

*NVDA (Windows, Firefox or Chrome; NVDA = Insert)*
1. Start NVDA. Open the page. NVDA+F7, Landmarks then Headings: as in VoiceOver step 1.
2. Press D and Shift+D to move by landmark, H by heading: nothing is skipped or out of order.
3. Tab through the whole page in focus mode: every stop is announced with a name and role, and
   nothing silent takes focus.
4. Steps 3 to 5 above: the problem, the filter count and "Copied" are spoken without focus
   moving; the Menu button reports collapsed and expanded.

*NVDA, recorded (Windows, no listening needed).* `web/scripts/nvda-pass.mjs` starts NVDA with its
voice muted, drives a visible Chromium through these steps and a scan with the keyboard, and
prints what NVDA said in each step, read from its log. Its header says how to set NVDA up once.
An agent can run it. It covers NVDA steps 1, 2 and 4 (headings, landmarks, lists and tables, by
NVDA's own keys) and a few of step 3's Tab stops (`web/tests/sound.ts` presses every one, without
a screen reader). It doesn't cover the Elements List or VoiceOver.

Write the results in the PR: who ran which reader, on what, and anything that sounded wrong. A
full pass also goes in `web/SCREEN-READER.md`, newest first.

## 7. Testing

**What must be tested.** Every behaviour change, with a test that fails without it. Every bug
fix, with a regression test. Every guard (URL guard, limits, path filters, wording checks),
broken on purpose once to see it fire. Never `if (!x) return` in a test: assert on the value.

| Kind | Where | Run one |
|---|---|---|
| Java unit and integration (70 classes, 832 tests counting each parameter case, December 2026; 12 classes need Docker for Testcontainers Postgres) | `service/src/test/java/dev/probe/`, mirroring the main package; tests that start the whole app or the scanner sit in `dev.probe` itself | `./mvnw -B test -Dtest=<Class>` |
| Fixture pages for probes | `service/src/test/resources/pages/<topic>.html`, cases as `data-case` and `data-expect-*` | add a case to an existing page before a new class |
| Probe self-tests | `probes/selftest/<name>.html`, loaded by `ContrastSelfTestTest`, `AxeProbeTest` or `audit/<Name>AuditTest` | as above |
| Website logic (Vitest, Node) | `web/tests/unit/<name>.test.ts` | `npx vitest run tests/unit/<name>.test.ts` |
| Every page held to the same rules: zoom, large text, text spacing, line length (`web/tests/fit.ts`); keyboard, HTML, contrast (`web/tests/sound.ts`) | `web/tests/pages.ts`, which lists them: a new page or view goes in it | `npm run test:every-page` |
| Website in a browser (Playwright, on the built site) | `web/tests/e2e/<name>.spec.ts` | `CI=1 npx playwright test tests/e2e/<name>.spec.ts` |
| Cost stop | `deploy/gcp/cost-stop/test_main.py` | `python -B -m unittest -v test_main.py` |
| The production image, proxy and sandbox | `deploy/local/prove.sh` (Docker, by hand) | `deploy/local/prove.sh --break-proxy` must fail |

- Reports in web tests come from `web/fixtures/` through `web/tests/fixtures.ts`; regenerate
  them with `./mvnw -B -q test -Dtest=ReportSchemaTest -Dprobe.writeFixtures=true`, never by hand.
- Browser tests assert roles and names, not CSS classes.
- A UI change is tested in a browser as the `verify-web-change` skill says: both builds, the
  specs, then the page used by keyboard, at 320px and 200%, and scanned by Probe. A new page or
  view goes into `.github/scripts/self-audit-urls.txt` and `web/tests/pages.ts`, or CI never
  scans it or holds it to the rules every page keeps.
- Scanner tests never add an allow-list or swap in the production `UrlGuard`; they use
  `PageServerGuard` and assert `PrivateServer` saw nothing.
- **Enough** means: the new behaviour, its edges from §2, and the failure path each have a test;
  the full suite for the touched areas passes; nothing is skipped or focused. Coverage has
  floors that only ever go up, never down:
  - Java lines: JaCoCo on `./mvnw -B verify` fails below the floor in `service/pom.xml` (93%;
    measured 94.1%, December 2026). The report is built, not committed:
    `target/site/jacoco/index.html` in `service/`.
  - The website's logic, `web/src/lib/`: `npm run test:coverage` (part of `npm run check`) fails
    below the floors in `web/vitest.config.mts`.

  A coverage number is not "enough": that is still judged in review.

## 8. Security and privacy

- **Secrets** live in Google Secret Manager (`probe-db-url`, the Turnstile secret) and reach the
  app as environment variables (`PROBE_DB_URL`, `PROBE_TURNSTILE_SECRET`). Never in the repo, a
  committed `.env`, a log line, a test or a command argument; `deploy/gcp/07-database-secret.sh`
  pipes it, and `deploy/gcp/15-tripwires.sh` hands its access token to curl on stdin
  (`-H @-`); `./check.sh deploy` refuses `Bearer $…` in a deploy script. Never print one.
- **Every URL the scanner touches goes through `UrlGuard`**: the submitted URL, each browser
  request and redirect hop, and each connection; the egress proxy (Smokescreen,
  `deploy/container/egress-proxy.flags`) repeats the deny ranges. Keep the two in step. Never
  weaken either to make a test pass.
- **Validate at the boundary.** The API checks size (`RequestShield`), the bot check
  (`BotCheck`, failing closed), the limits (`RateLimiter`, per address, site, network and day)
  and CORS before anything is queued. New input gets the same.
- **No auth, on purpose.** The API is public with no shared secret (HANDOFF.md §9); don't add
  one, and don't add user accounts.
- **Escape output.** The website renders report text as text, never as HTML
  (`dangerouslySetInnerHTML` only for constant JSON-LD and the head scripts). Markdown it
  generates (`web/src/lib/markdown.ts`, `web/src/lib/agent-prompt.ts`) escapes or fences what
  came from a scanned page and says it is data, not instructions. A link built from report data
  goes through `isWebAddress` (`web/src/lib/overview.ts`). SQL is parameterised; `.formatted()`
  only ever splices in constants.
- **Personal data.** Screenshots can show whatever the scanned page showed; they are kept only
  as long as the privacy page says (`web/src/app/privacy`). Don't log scanned page content,
  report bodies, full client addresses (log the network) or a URL's path and query (log its
  site with `LoggedUrl.of`).
- **Dependencies.** Exact versions everywhere (`./check.sh deploy` refuses a range in
  `deploy/gcp/cost-stop/requirements.txt` and `deploy/gcp/cost-stop/requirements-dev.txt`, whose
  ruff also carries its hashes). Dependabot opens weekly updates for Maven, npm,
  Docker, pip and actions (`.github/dependabot.yml`); `web.yml` fails on a high vulnerability in
  shipped npm packages. A cost stop update is live only after `deploy/gcp/14-cost-stop.sh`.
  Base images by digest, the tests' Testcontainers images too (`PinnedImagesTest`, which says how
  to move one; Dependabot can't); actions by full commit SHA with `permissions: contents: read`.
  A tool CI downloads is an exact release checked against its SHA-256 (`.github/workflows/checks.yml`).
  Two things in the image are not pinned, on purpose (the `Dockerfile` says why): apt packages
  (signed by Ubuntu; pinned versions vanish from its archive), and Chromium, whose version is
  Playwright's and whose download Playwright checks by size, not hash.

## 9. Performance

- **The site:** layout shift is 0 on every page at desktop, tablet and phone sizes; on slow 4G
  every page is checked on the phone, and the landing page and a filtered report on every size
  (`web/tests/e2e/layout-shift.spec.ts`, `SLOW_EVERYWHERE`). A visit makes
  no request to another site except the scan API and Cloudflare's bot check, both only from the
  scan box (fonts are self-hosted by `next/font`). Static export only: no server code.
- **The scanner:** every page has a deadline (`probe.timeout`, 120s) that kills only its own
  browser; a scanned page may make 400 requests; a stored screenshot is at most 2 MB. The worker
  drains the queue and exits, so nothing runs while nobody scans, except a worker twice a day to
  delete old scans (`deploy/gcp/16-daily-cleanup.sh`).
- **Cost:** the limits, tripwires and the £10 budget in `deploy/README.md` are part of the
  design. A change that adds requests, scans or log volume says what it does to them.
- **CI:** Web must finish inside its 30 minutes; a slow new spec runs fewer variants rather than
  raising the limit.

## 10. Skills and agents

Run a skill by asking for it by name. "repo" skills are in `.claude/skills/` (third-party ones
pinned in `skills-lock.json`; restore with `npx skills experimental_install`); "yours" are
installed in your own Claude Code, so check your list before relying on one.

<!-- skills:start -->
| Doing | Skill | Lives in |
|---|---|---|
| Adding a file, package, probe, fixture or test | `project-structure` | repo |
| Writing a helper (look first) | `reuse-first` | repo |
| Proving a website change works | `verify-web-change` | repo |
| Releasing: the PR from `staging` into `main`, and the check after it | `release-to-main` | repo |
| Deploying or rolling back the scanner | `release-scanner` | repo |
| UI and UX work on the site | `frontend-ui-engineering`, `web-design-guidelines` | repo |
| React and component design | `vercel-react-best-practices`, `vercel-composition-patterns` | repo |
| An accessibility audit | `accessibility-engineering` | repo |
| Reviewing a change before merge | `code-review-and-quality` | repo |
| CI and quality gates | `ci-cd-and-automation`, `constraint-driven-development` | repo |
| A whole-site performance, SEO or security pass | `web-quality-audit`, `best-practices` | repo |
| Git hooks | `setup-pre-commit` | repo |
| Finding another skill | `find-skills` | repo |
| Reviewing a branch or PR against this file | `code-review`, `pr-review-toolkit:review-pr` | yours |
| Anything touching the API, the guard, the worker, input or data | `security-review`, `owasp-security`, `secure-code-review` | yours |
| Accessibility review of a page or design | `accessibility-review`, `accessibility` | yours |
| Visual design of a new screen | `frontend-design:frontend-design` | yours |
| A chart on the report's overview | `dataviz` | yours |
| Designing a Java package's interface, or where a seam goes | `codebase-design` | yours |
| Seeing a change running; driving a browser | `run`, `agent-browser` | yours |
| Tidying a finished change | `simplify` | yours |
| Making or improving a skill | `anthropic-skills:skill-creator` | yours |
<!-- skills:end -->

**Parallel subagents (2 to 4)** for wide audits, changes that cross `service/`, `web/` and
`deploy/`, and independent reviews. Give each one area and a read-only brief: the goal, the
folders, what you have ruled out, and "report findings with file:line; change nothing". Don't
hand one your conclusion to confirm; give it the code. Merge their findings yourself and check
any claim you can't see evidence for. One agent per worktree when they write.

## 11. Definition of done

The same list is in `.github/pull_request_template.md`; `./check.sh repo` keeps them identical.

<!-- dod:start -->
- [ ] I read ENGINEERING.md and the code this changes, and followed the patterns already there.
- [ ] `./check.sh --changed` passes locally after the final edit (CI must be green too before merging: §3).
- [ ] Each new test or guard was seen failing (the code broken on purpose) before it passed.
- [ ] Every bug fix has a regression test (or there is no bug fix here).
- [ ] I used the change for real (the CLI on a page, or the built site in a browser), not only the tests.
- [ ] UI (or no UI changed): keyboard sweep, accessibility tree, 320px, 200% zoom, reduced motion and forced colours checked; screenshots attached.
- [ ] Nothing claims a page meets WCAG: no "compliant", "passes WCAG", score or badge.
- [ ] No check switched off: no suppressions, skipped or focused tests, or lowered thresholds.
- [ ] No secrets, tokens, database URLs or personal data in the diff, the tests or the logs.
- [ ] Docs and skills updated where behaviour or commands changed.
- [ ] Anything not done or not verified is written in this PR.
<!-- dod:end -->
