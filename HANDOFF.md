# Probe: project handoff

Written 2026-11-20, before any code, as the project's brief. It is still the brief: its product,
security and wording decisions win where another document disagrees (ENGINEERING.md says how work
is done; README.md says what Probe does today).

**State (December 2026):** built and live. The website is www.wcagchecker.dev (the site is named
WCAG Checker; Probe is the engine), the hosted scanner runs on Cloud Run, and the command-line
tool ships in the same jar. Sections below that describe plans are kept as the record of what was
decided and why. Some carry a later decision with its date (§3, §4); a plan with no such note may
have been built differently since, and README.md says what exists.

## 1. How to work with me

- I am Jordan, a frontend developer. Strong in TypeScript, React and Next.js. Comfortable with Python, Postgres, Docker, Terraform, Git and CI. Cloud experience: Cloudflare, Vercel, GCP.
- I am **new to Java** and chose it to learn it for the job market. Explain each Java or Spring idea the first time it appears, and build in small steps that run.
- "I want to build this with you, step by step. Ask me before assuming anything material."
- Do not suggest AWS. It was considered and rejected.

## 2. What Probe is

An accessibility audit service (working title Probe, folder `AAA-Probe`).

- Takes a URL and loads it in a real browser.
- Measures it against WCAG 2.2, up to level AAA.
- Returns findings as data with **computed fixes** (for example the exact colour that would pass), not generic advice.
- Reports honestly what it waited for, what it skipped and what it could not measure.
- A Next.js frontend shows a readable report.

**What sets it apart** (from the research): deterministic computed fixes, AAA on by default, and a first-class "could not measure" section. It competes on honesty, not on how many issues it detects.

**The tool itself must pass its own audit at AAA. That is the point of it.**

## 3. Decisions made

| Topic | Decision |
|---|---|
| Backend language | Java with Spring Boot (replaced an earlier Python choice) |
| Rule engine | axe-core for breadth, pinned and injected into the page; custom probes for depth and computed fixes. WAVE ruled out (its terms forbid automated use outside the paid API) |
| Crawling | No open-ended crawler. Scan one URL in v1. Later: a list the user picks, nav links or sitemap pages, with fixed caps chosen by checkboxes. One audit per URL under a shared group id |
| Hosting | Not AWS. **GCP Cloud Run** (decided 22 November 2026): a new project `probe`, region europe-west2 (London). The API is a Cloud Run service, the worker a Cloud Run Job, one image (`deploy/README.md`). No Kubernetes |
| Database | Start on Neon serverless Postgres (pauses when idle). Keep to plain Postgres and standard JDBC so a later move to Cloud SQL is a dump, restore and connection string change |
| Cost approach | Everything scales to zero when idle. A hard cap on concurrent workers acts as the spending limit |
| Frontend hosting | Next.js on Vercel |
| Theme handling | Playwright colour scheme emulation, set before first paint. The report records what was requested and whether it took effect |
| Contrast on gradients or images | Report the worst pixel with the measured range and a flag. "Could not measure" only when sampling fails |
| Contrast method | Hybrid: ink from computed style with opacity folded in, ground sampled from pixels behind the glyph box |
| Caching | About ten minutes by idempotency key, a `force` flag to bypass, `cached: true` plus age in the response |

## 4. Decisions still open

1. ~~**Fly.io or GCP** for the API and worker.~~ Decided 22 November 2026: GCP Cloud Run (§3).
2. **Build order.** The research recommends shipping the engine first as a command-line tool and GitHub Action that run in the user's own CI runner (this removes the SSRF, abuse and data storage exposure), with the hosted paste-a-URL scanner second. The original brief has the hosted scanner first. Not yet decided.
   24 November 2026: the GitHub Action was dropped; Probe ships as the hosted scanner and the command-line tool.
3. ~~**Neon runs on AWS and Azure data centres, not GCP.**~~ Decided 22 November 2026: Neon (its AWS London region, next to Cloud Run's), reached over TLS with the certificate checked; its connection string lives in Secret Manager. No AWS account is involved.
4. Feedback on the report page mockup (section 11).

## 5. Architecture

```
Caller (Next.js app or CI)
  -> Audit API
       POST /v1/audits   {url, theme, viewport_width, level}
                         -> 202 {id, status}, or 200 if cached
       GET  /v1/audits/{id}
       /healthz, /readyz
  -> Postgres job queue (SELECT ... FOR UPDATE SKIP LOCKED, lease, retry, dead-letter)
  -> Worker (Playwright + JavaScript probes injected into the page)
  -> Postgres (results) and object storage (screenshot crops, v2)
```

- A request id is propagated into OpenTelemetry traces.
- "The app never imports Playwright. The only coupling is the HTTP contract."
- ~~Shared secret header between app and service in v1.~~ No shared secret: the API is public (decided 22 November 2026, see §9). No user accounts.

**GCP shape (built in S3, `deploy/`):** API on Cloud Run (scales to zero). The worker is a Cloud Run Job that the API starts after inserting the audit row; it drains the queue and exits. The worker must exit rather than poll, or the database never pauses.

**Planned Java stack:** current long-term-support Java, Spring Boot, Maven, Spring Web with validation, Postgres through Spring's JDBC client with hand-written SQL, Flyway migrations, Playwright for Java, JUnit 5 and Testcontainers, Spring Boot Actuator for health and readiness, OpenTelemetry. One codebase with two run modes (API and worker) through Spring profiles. Worker container about 2 to 3 GB of memory.

## 6. Database

| Table | Columns |
|---|---|
| `audits` | id, url, theme, viewport_width, level, status (queued / running / done / failed), idempotency_key (unique), ready_report (jsonb), attempt_count, created_at, started_at, finished_at, failure_reason |
| `findings` | id, audit_id, probe, criterion, severity (fail / warn / exempt), selector, sample_text, measured (jsonb), required (jsonb), exemption_reason |
| `suggestions` | id, finding_id, kind (colour / spacing / unit / markup), current, proposed, snippet, explanation |
| `screenshots` | id, finding_id, storage_key, element_rect |
| `audit_events` | id, audit_id, kind, detail, at |

"Findings keep `exemption_reason` rather than dropping exempt elements."

**Additions recommended and not objected to:**

- A nullable site or group reference on `audits`.
- A stable fingerprint on each finding (probe or rule id + normalised URL path + hash of a normalised element signature + colour pair for contrast), needed for v3 diffs.
- A `source` column on `findings` (axe or custom probe).
- Per audit, record the axe version, Chromium version, options, viewport and readiness condition.
- A three-state result model: failed and measured / needs human review / not tested, with a reason code.

## 7. Probes

Probes are JavaScript that runs inside the scanned page, whatever the backend language.

| Order | Probe | WCAG criterion |
|---|---|---|
| 1 (v1) | Contrast | 1.4.6 and 1.4.3 |
| 2 | Target size | 2.5.5 |
| 3 | Reflow | 1.4.10 |
| 4 | Text zoom | 1.4.4 |
| 5 | Accessible names | 1.1.1, 2.4.4, 4.1.2 |
| 6 | Heading order | 1.3.1 |

**Probe rules, learned the hard way (verbatim from the brief):**

- "Measure contrast through a 1×1 canvas so `oklch()` and `color-mix()` resolve, compositing every translucent layer to build the real ground. Do not regex colours out of stylesheets."
- "Fold an element's own opacity, and its ancestors', into the ink before measuring."
- "Set the theme before first paint. Never flip it at runtime."
- "Exclude loading skeletons, and report that you did."
- "For target size, hit test from the control's own centre with `elementFromPoint`, scroll it into view first, and treat a 44px square rather than a circle."
- "Exclude controls inside a collapsed or off-canvas ancestor that is entirely outside the viewport."
- "Text that cannot be enlarged comes back at exactly 1.0x. Never work around a product bug inside a probe."
- "A self test injects a deliberately broken element per probe and asserts each one still fires."

**Also agreed:** verify every computed fix by measuring it again before showing it.

## 8. axe-core: what to know

Researched at version 4.14.0.

- 105 rules, 15 off by default (including `target-size`, all three AAA rules, and the experimental and deprecated ones).
- The only AAA rules are `color-contrast-enhanced` (1.4.6), `identical-links-same-purpose` (2.4.9) and `meta-refresh-no-exceptions`.
- It has no 44px rule (2.5.5), and nothing for reflow, non-text contrast or focus appearance. Roughly 20 of the 55 A and AA criteria have a default rule.
- Use it as a discovery pass. Feed its `incomplete` contrast nodes (keyed by `messageKey`) to Probe's own pixel probes.

**Traps:**

- The AAA contrast rule appears to pass text that already fails AA. Run both contrast rules and check `data.contrastRatio`. This needs a local test.
- A contrast pass can include invisible elements.
- Asking for violations only (`resultTypes`) cuts `incomplete` to one node per rule. Always request full results.
- Contrast returns `incomplete` for background images, gradients, overlapping elements, pseudo-elements and foreground alpha.
- Pages with a strict Content Security Policy need the browser context created with CSP bypass.
- Deque's documented pattern for frames is `axe.runPartial` per frame, then `axe.finishRun`.
- Pin the version and record it per audit. Treat an engine upgrade as a baseline reset.

**Licence (MPL 2.0):** using the unmodified file on a server carries no obligations. Keeping the file in the repository or image means keeping its notice. "Uses axe-core" in plain text is allowed; "axe" in the product name or logo is not.

**Not verified:** Deque publishes an official axe-core Java library with Playwright support. Check the current release before relying on it.

## 9. Security, before anything is public

Verbatim from the brief:

- "Resolve the hostname and reject private, loopback, link-local and metadata addresses. Check the resolved IP, not the string."
- "Rate limit per IP and cap concurrent browsers."
- "Hard per-audit timeout, then kill the browser."
- "Cache by idempotency key so a refresh does not launch another browser."
- "Never follow redirects into a private address."
- "Shared secret header between app and service in v1. No user auth."

**Decided 22 November 2026: no shared secret.** The viewer is a static Next.js export on
Vercel that calls the API from the visitor's browser, so any secret in it would be public and
protect nothing. The API is public and is protected by S2's per-client rate limit, the queue
cap, the global cap on running browsers and CORS (the viewer's origins only). No user auth, as
before.

**Decided 24 November 2026: tighter limits and a bot check**, so scanning stays within what
Probe can pay for. Per address 3 scans an hour and 10 a day; per site 5 a day; everyone
together 75 a day (a day is midnight to midnight UTC); the same page within an hour gets the
earlier scan. Cloudflare Turnstile on the scan form (managed: most people see nothing, some get
one checkbox), checked by the API, failing closed. Turnstile's site key is public by design,
unlike a shared secret; its secret key stays on the API.

**Decided 9 December 2026: checks of up to 5 pages, and higher limits.** A visitor may tick a box
to check up to 4 more pages of the site, picked from its sitemap (or its menu), one per section.
Each page counts as one scan: per site 10 a day, everyone together 150 a day and 2,000 a month.
The address's own limits count the submission once.

From the research:

- A DNS check before connecting does not stop DNS rebinding. Validate at connect time.
- Browser redirects and subresource requests must be intercepted in the worker or sent through a filtering egress proxy (for example Stripe Smokescreen).
- The Playwright Docker image runs as root, which disables the Chromium sandbox. Use a non-root user and a seccomp profile.
- Put SSRF defence in the application or a proxy. Do not rely on cloud network rules alone. Any claim about GCP network-level blocking is unverified.

## 10. Wording and legal limits

- Never say "compliant" or "passes WCAG". No conformance score and no approval badge. The US regulator fined accessiBe $1M over automated-compliance claims.
- "AAA" in the name and the planned v3 badge are the features most likely to read as a compliance claim. Handle with care.
- Automated tools detect roughly 13% to 40% of barriers. The report page should say so plainly: "An automated scan can't show a page is accessible. It shows what was measured."
- No law requires AAA. The European Accessibility Act has applied to consumer ecommerce since 28 June 2025 and reaches UK sellers targeting EU consumers.

## 11. Report page design

A mockup was shown in chat only and is not saved. It had:

- A header with "Copy link" and "Scan again".
- A conditions card: URL, date, theme, viewport width, level, axe-core version, what the scan waited for, what it skipped.
- Three counts: Failed and measured / Needs a human / Not tested.
- A contrast finding with the selector, measured ratio, required ratio, three swatches (current, AA fix, AAA fix), a copyable CSS line and the note "Ground measured from pixels behind the text. Fix re-measured before showing."
- A target size finding with measured and required sizes.
- A "Needs a human" item (text over a photo, with worst and best pixel ratios).
- A "Not tested" list with reasons.

The Next.js app should accept the form at once and show progress states ("Starting browser", "Loading page", "Measuring") while the service wakes.

## 12. Cost

All figures are estimates. Scan time and memory are **unmeasured**.

| Usage | Per month |
|---|---|
| Idle, with Neon | about $0 to $1 |
| Idle, with Cloud SQL | about $10 |
| 1,000 scans | add about $1 |
| 10,000 scans | add about $5 to $10 |

Cold start estimates: API with Java 3 to 8 seconds, worker with browser 10 to 30 seconds, the scan itself 10 to 40 seconds.

## 13. Build order

From the brief:

- **v1, thin slice:** service, Postgres queue, one worker, contrast probe only, Dockerfile, a single page that submits a URL and renders findings. **Acceptance:** paste a URL, see a real contrast failure with a computed fix, and the app degrades gracefully when the service is stopped.
- **v2:** remaining probes, screenshot crops, suggestions, permalinks, self test endpoint.
- **v3:** history and diffs, a GitHub Action that fails a pull request on a new violation, a badge.
  (24 November 2026: the GitHub Action was dropped; Probe ships as the hosted scanner and the command-line tool.)

**Proposed first step once the open decisions are settled:** repository layout, the Postgres schema as Flyway migrations, and the queue claim query, in Java with Spring Boot and Maven.

**Proposed layout and rough size of v1 (about 3,000 to 4,000 lines including tests):**

```
probe/
  service/            Java, Spring Boot (API and worker in one codebase)
    api/              HTTP endpoints, input validation, SSRF checks
    queue/            claim a job, lease, retry, dead-letter
    worker/           launch browser, run probes, save findings
    fixes/            compute the colour or size that would pass
    db/migrations/    SQL files that create the tables
  probes/             JavaScript that runs inside the scanned page
    contrast.js
    selftest/         one deliberately broken element per probe
  web/                Next.js app: submit form and report page
  Dockerfile
```

## 14. Engineering rules

Verbatim from the brief:

- "After writing any guard or test, break the thing it guards and watch it go red before trusting it."
- "Never write `if (!x) return` in a test. Assert on the value and let it fail with the input it could not parse."
- "Run the type check and the test suite after the final edit, not before it."
- "Do not use shell heredocs or `node -e` to write code containing backslashes or regexes. Use file edits."

What not to do:

- "No Kubernetes. One container per service on Fly or Cloud Run. No user accounts in v1. No ML. No generic advice strings in place of computed fixes. Do not add a probe without adding its self test case."

## 15. Things that need a hands-on test

1. Whether the Chromium sandbox works on the chosen host.
2. Real scan time and memory.
3. Real cold start times.
4. axe-core under a strict Content Security Policy.
5. `color-contrast-enhanced` behaviour at 3:1, 4.5:1, 6.9:1 and 7:1.
6. An egress proxy against DNS rebinding.
7. How often sites block scanners coming from data-centre addresses.
8. Fingerprint stability across site rebuilds.
9. The exact shape of captured axe results.
10. Neon's regions, free tier limits and wake-up time.

## 16. Where the research lives

- `reports/Probe accessibility audit research.md`: the combined report. It was written when Python and AWS were the plan, so its Python integration and AWS deployment sections are out of date. Everything else stands.
- `research_notes/Probe accessibility audit research/`: five notes files.
  - `axe_core_scope_and_integration.md`
  - `competitors_and_pricing.md`
  - `aws_and_browser_running_costs.md` (AWS figures are historical; the non-AWS comparisons are still useful)
  - `law_market_and_automation_limits.md`
  - `business_model_security_and_operations.md`

**Competitor prices read 2026-11-15:** Pope Tech free for 25 pages, from $25 a month, API and CI from $225 a month. WAVE API $0.025 to $0.04 per credit. TPGi ARC $0.10 per URL. Stark $198 per user per year. Siteimprove about $15,000 a year and up. The 2026 competition for fixes is LLM-based remediation, which is why deterministic computed fixes are the angle.
