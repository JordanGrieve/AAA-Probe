# Plan: making Probe's results usable (report viewer first)

> 24 November 2026: the GitHub Action was dropped; Probe ships as the hosted scanner and the command-line tool. Mentions of the Action below are the plan as it was.

Drafted 21 November 2026 from [the frontend research](research_notes/frontend_report_ux.md) and
Probe's first real-site scan. HANDOFF.md still wins where they disagree.

**Goal:** a person we present results to (client, manager, designer or developer) can see what's
wrong, what to fix first, who should fix it and what wasn't checked, and can make a decision
from that. No score, no badge, never "compliant".

**Approach:**
1. Enrich the engine's report, because the frontend can only show what the report contains.
2. Build a **report viewer**: a Next.js app that opens Probe's reports in the browser. No server,
   so no uploads and no SSRF exposure.
3. Add the hosted paste-a-URL scanner afterwards. It reuses the viewer's components.

---

## 1. What the others do, and what Probe does

| What established tools do | Who does it | Probe's plan |
|---|---|---|
| Point at the exact element: highlight, screenshot, selector, HTML | All of them | **Match:** a screenshot with the element outlined, plus the selector and HTML (phase 1 and 2) |
| Group by problem, then list instances | axe, Accessibility Insights, Pope Tech | **Match:** one row per rule or colour, expanding into instances |
| Collapse repeats across a site; flag template issues | Pope Tech regions, axe Monitor components | **Match**, from a folder of page reports (phase 3) |
| Rank what to fix first | Siteimprove (points per fix), TPGi (top errors) | **Better:** ranked by **how many failures one fix clears**, with no score behind it |
| Generic "how to fix" advice | All of them | **Better for contrast:** a verified colour, plus **one colour that fixes a whole group**. For axe rules: our own plain-language explanation, clearly marked as guidance, not a computed fix |
| A separate "needs review" queue | axe, Accessibility Insights, Siteimprove | **Better:** each item shows *why* automation couldn't decide, with its evidence (for example the measured range over a gradient). A person records a decision |
| Show what wasn't checked | Rarely (Accessibility Insights' "incomplete") | **Better:** "Not tested" with reasons, plus a **WCAG coverage map**: which criteria automation checked, partly checked or can't check |
| Dismiss items with an audit trail | Pope Tech, Siteimprove | **Match, in git:** decisions saved to a file committed to the repo, so git records who decided and when. The GitHub Action respects it |
| Compare with the last scan | Pope Tech, axe Monitor | **Match:** load two runs and see new, fixed and still present (phase 3) |
| Share one issue | axe "Share Issue", Accessibility Insights "File issue" | **Match:** copy one finding as a GitHub issue or as Markdown (phase 2). Permalinks come with the hosted scanner |
| Route issues to owners | Siteimprove responsibility filter | **Match:** each rule tagged design, development or content, and the viewer filters by it |
| Export for stakeholders | Pope Tech PDF/CSV, Accessibility Insights HTML | **Match:** print to PDF from the viewer, and JSON |
| Scores and grades | Lighthouse, Siteimprove, axe Monitor, Silktide | **Won't do** (HANDOFF §10) |
| AI-guessed fixes | Silktide, axe automated guided tests | **Won't do** ("No ML", HANDOFF §14) |
| Overlays that "fix" the page | accessiBe and others | **Won't do** |

---

## 2. Phase 1: engine work the viewer needs

Each item ships with tests and red checks, like everything so far.

### 1.1 A versioned report contract
- Add `schemaVersion` to the report JSON, starting at `1`.
- Write `schema/report.schema.json` (JSON Schema) by hand, as the one contract between engine
  and viewer.
  - A Java test validates real engine output against it.
  - The viewer's TypeScript types are generated from it, so a field renamed on one side breaks
    the build on the other.
- A breaking change bumps the version, and the viewer says "made by a newer Probe" instead of
  rendering something wrong.

### 1.2 Fix groups: "what to fix first"
A new `fixGroups` section in the report, computed by the engine, not the viewer.
- **Contrast:** group failures by ink colour (and later by the CSS custom property that sets
  it). For each group:
  - Find one hue-preserving colour that meets the level on every ground in the group, using the
    existing `ColourFix` search against the hardest ground.
  - Apply it to every member in the page and re-measure, as fixes are verified today.
  - If no single colour works, because the grounds sit on both sides of the ink, say so and keep
    the per-element fixes.
- **axe:** group by rule. Its fix is axe's description plus our explanation, never presented as
  computed.
- **Order:** level A before AA before AAA, then the number of failures cleared, then the number
  of pages affected (phase 3). Ties keep document order.
- **Example:** on the real site, 20 contrast failures become 2 groups: grey `#9397ab` to `#abb0c4`
  (15) and accent `#9184d9` to `#a599ef` (5).

### 1.3 Evidence screenshots
- After measuring, take one clean full-page screenshot, capped at about 15,000px tall and
  saved as JPEG. Record each finding's box in page coordinates.
  - The viewer draws the outline and crops on the fly, so one image serves every finding.
  - The probe's existing screenshots hide the text, so they can't be used for this.
- **Output:** `probe <url> --screenshot <file>` writes the image, and the report (still on stdout)
  names it (see decision D1). The Action saves `page-NNN.jpg` next to `page-NNN.json` and uploads
  both.

### 1.4 Where the colour comes from
- Use the Chrome DevTools Protocol (`CSS.getMatchedStylesForNode`) to find the rule that set
  `color` and, where there is one, the custom property behind it (`--color-neutral-400`).
- The report adds `source: {property, selector, stylesheet}`.
- Fix groups then say "change `--color-neutral-400`", which is what a designer acts on.
- Do this after 1.2 and 1.3: it's the most technically uncertain item.

### 1.5 Rule content: plain language, who it affects, who fixes it
- A `rules/` data file, one entry per contrast rule and per axe rule seen in practice:
  - a one-sentence problem in plain English;
  - who it affects (for example "people with low vision, and anyone in bright sunlight");
  - an owner tag (design, development or content);
  - the WCAG criterion.
- Written in our own words. Deque's rule pages are only linked.
- The engine copies the matching entry into each finding, so a report stands on its own.
- Start with the 20 axe rules that fail most often; others fall back to axe's own text.

### 1.6 Small additions
- An HTML snippet for contrast findings (axe findings already have one).
- The ink colour's opacity shown in words, not as an 8-digit hex.

---

## 3. Phase 2: the report viewer (`web/`)

### Technology
- Next.js (App Router), TypeScript, **static export** (`output: 'export'`), hosted on Vercel.
- **Everything runs in the browser.** Reports are opened from disk and never uploaded. Say so on
  the page: it's what makes client data safe to open.
- Types generated from `schema/report.schema.json`.
- Tests:
  - Vitest for logic;
  - Playwright for the pages;
  - golden reports produced by the engine's own tests and committed as fixtures.
- **Probe audits its own viewer.** A CI job serves the built viewer with a demo report and runs
  the Probe Action against it at `fail-on: AAA` (HANDOFF §2: "The tool itself must pass its
  own audit at AAA").

### Ways to open a report
1. Drop or choose a report folder or `.zip`: a single page, or the Action's artifact with many pages.
2. The demo report bundled with the viewer, a scan of the `reveal.html` fixture, so anyone can see it working.
3. Later, with the hosted scanner: `/r/<id>` loads a stored report.

### Views for a single page, in build order
1. **Overview**
   - URL, date, the notice, and the conditions card (browser, viewport, scheme, what Probe waited
     for, what it couldn't look inside, the axe version).
   - Three equal counts: Failed, Needs a human, Not tested. Since H1 these live in the
     "What was measured" chart, with what each is made of, not in separate cards.
   - **What to fix first:** the fix groups, each one line, for example "Lighten grey `#9397ab` to
     `#abb0c4` (verified), which clears 15 failures: nav, footer, card captions". Swatches show
     before and after.
2. **Findings:** three equal tabs.
   - Filters: level, owner (design, development, content), rule.
   - Each row: the text or element, the problem in plain words and the evidence. Expanding it
     shows the screenshot crop with the element outlined, the selector, the HTML and **Copy fix**.
3. **Finding detail** (deep-linked inside the loaded report with `#finding-<id>`).
   - What's wrong, who it affects and the evidence.
   - For contrast: measured ink, ground and ratio, the fixes at each level, the CSS line to
     copy, and "Ground measured from pixels behind the text. Fix re-measured before showing."
   - For needs-a-human items: why automation couldn't decide, the worst and best pixels, and
     what a person should look at.
   - **Copy as GitHub issue** (Markdown) and **Copy as Markdown**.
4. **Not tested:** grouped by reason, each with a plain explanation (for example "visually hidden:
   screen-reader text, not shown on screen, so it has no contrast to measure").
5. **Coverage:** every WCAG 2.2 criterion at the chosen level, marked:
   - checked by Probe;
   - checked by axe;
   - partly checked;
   - **not checked: needs manual testing**.

   This is the honest answer to "is that everything?".
6. **Print / PDF:** a print stylesheet that lays out the overview, fix groups and findings for
   forwarding to a client.

### Recording decisions on "needs a human" items (phase 2b)
- A reviewer marks an item **meets**, **doesn't meet** or **not applicable**, with a note.
- Decisions save to `probe-decisions.json`. Committing it to the repo means git records who and when.
- The viewer applies the file when it opens a report. The Action gains an input to read it:
  - a dismissed item no longer fails the job;
  - a decision whose element changed is shown as "re-check".

---

## 4. Phase 3: several pages, and comparing runs (still in the viewer)

- **Site view:** opening the Action's artifact shows a list of pages with counts.
- **Repeats collapsed:** a failure with the same rule and selector on several pages becomes one
  row, "on 12 of 15 pages", with a likely-template badge.
- **Fix groups across the site:** one colour change can clear failures on every page.
- **Compare:** open a second run and see new, fixed and still present.
  - Matching by rule, selector and text needs care. Selectors shift when a page changes, so
    test on real sites.
- **In the Action:** with a baseline, fail only on new failures (HANDOFF v3: "fails a pull
  request on a new violation").

## 5. Phase 4: the landing page, dashboard and hosted scanner

Started 22 November 2026, after looking at accessibilitychecker.org. Its flow: paste a URL on
the landing page, get a dashboard straight away, then dig into the issues.
- **We take the flow:** landing page, scan, instant overview with charts, drill-down.
- **We don't take** its "NOT COMPLIANT" label, its 50% score or its lawsuit wording (HANDOFF §10).

**Decided 22 November 2026:**
- The dashboard leads with counts and charts. **No score.**
- The frontend and backend are built **in parallel**, against the API contract below.
- Scans need **no signup**, and the results are shown in full. Abuse is limited per IP.

### The dashboard: charts that measure, not grade

All charts are drawn from the report alone, so they work for a dropped-in report too.
1. **What was measured:** Failed, Needs a human and Not tested, as one bar with its numbers.
2. **Failures by level:** A, AA and AAA.
3. **Failures by WCAG principle:** Perceivable, Operable, Understandable and Robust. The
   principle is the first digit of each finding's `about.criteria`.
4. **Fixes that matter most:** the top fix groups, as bars of how many failures each one clears.
5. **Coverage:** of the criteria at the chosen level, how many are checked, partly checked and
   not checked. This is what we show where the others show a compliance table.

**Charts are plain SVG or CSS, with no chart library.** Each one:
- has a visible title and its numbers printed on it;
- has a data table a person can expand;
- uses patterns or labels as well as colour;
- passes Probe's own audit at AAA.

### The landing page

- `/` becomes the landing page. The viewer moves to `/view`, and the example reports stay.
- **Hero:** a URL box and a "Scan" button.
  - Until `NEXT_PUBLIC_PROBE_API` is set, the box says the hosted scan is coming. It links to
    the example dashboard and to the GitHub Action.
- **Sections:**
  - What Probe measures. Colours are measured from pixels, and every fix is verified in the page.
  - What it can't tell you, using the notice, plus the coverage numbers.
  - How to use it: the scan box, the GitHub Action, or opening a report file.
- **Wording:** no fear of lawsuits, no "compliant", no score.

### The scan flow in the frontend

1. **Submit:** `POST /v1/audits`, then go to `/scan?id=<id>`.
2. **Progress:** shows Queued, Starting browser, Loading page and Measuring, polling
   `GET /v1/audits/{id}`. An `aria-live` region announces each change.
3. **Done:** the dashboard opens with the report and its screenshot.
4. **Permalink:** `/r?id=<id>`. Query strings, not paths, because the site is a static export.
5. **Errors:** each failure code below gets a plain sentence. If the service is down, the page
   says so and points to the GitHub Action (HANDOFF §13: "degrades gracefully").

### The API contract (both sides build to this)

```
POST /v1/audits          {"url": "https://example.com/", "turnstileToken": "...", "pages": 5}
  "pages": optional, a whole number from 1 to 5 (1 when left out): how many pages of the site to
      check, the url first. Above 1 it starts a check: the url is scanned, then up to pages - 1
      others from the site's sitemap (or, with none, its menu), one per section.
  202 {"id": "<uuid>", "status": "queued", "check": null | "<uuid>"}
      (id is the url's own audit; check is set when pages is above 1)
  200 the same body, when the same URL was scanned (or checked, with the same pages) in the last hour (cache)
  400 {"error": "invalid-url" | "blocked-address" | "invalid-pages", "message": "..."}
  403 {"error": "bot-check-failed", "message": "..."}
      (the bot check is on and the token is missing, refused, or Cloudflare can't be asked)
  413 / 411 {"error": "invalid-url", "message": "..."}  (a body over 8 KB, or of unknown length)
  429 {"error": "rate-limited", "message": "...", "limit": "address" | "site" | "daily" | "busy"},
      with Retry-After ("busy": the scanner's queue is full)
GET /v1/audits/{id}
  200 {"id", "url", "status": "queued" | "running" | "done" | "failed",
       "stage": null | "starting-browser" | "loading-page" | "measuring",
       "createdAt", "finishedAt": null | time,
       "failure": null | {"code": "blocked-address" | "load-failed" | "site-blocked" | "timeout" | "internal", "message"},
       "report": null | <report.schema.json>,
       "screenshot": null | "/v1/audits/{id}/screenshot",
       "reflowScreenshot": null | "/v1/audits/{id}/screenshot-320"}
  404 {"error": "not-found", "message": "..."}
GET /v1/audits/{id}/screenshot        image/jpeg
GET /v1/audits/{id}/screenshot-320    image/jpeg: the reflow check's, the page 320 CSS pixels wide
GET /v1/checks/{id}
  200 {"id", "url", "pages": 2-5, "status": "running" | "done", "createdAt",
       "foundIn": null | "sitemap" | "menu" | "none" | "unread"  (null until the url's scan has
                    looked, and for good if it failed; "none": looked, found nothing to add;
                    "unread": couldn't look, as the page left no time or the read failed),
       "stoppedBy": null | "site" | "daily"  (the limit that kept pages out, if one did; "daily"
                    also covers the month's scanning time running out),
       "audits": [{"id", "url", "status", "stage", "failure"}]}  (the url first, then in scan
                                                       order; each report is at /v1/audits/{id})
  404 {"error": "not-found", "message": "..."}
```

- A check's other pages are found and queued when its url's scan finishes, so `audits` grows
  from one entry; "done" means every page queued has finished and no more will be added. Each
  page counts as one scan against the site's and everyone's limits (`stoppedBy` when one ran
  out); the address's own limits count the submission once.

- CORS allows the viewer's origins only.
- `turnstileToken` is Cloudflare Turnstile's token from the scan form (`web/src/lib/turnstile.ts`).
  It is needed only while the API's bot check is on (`probe.api.turnstile.secret` set), and
  works once. A cached answer (200) needs none.
- A mock of this API (`web/scripts/mock-api.mjs`) lets the frontend be built and tested without
  the Java service.

### The backend

- **One codebase with two Spring profiles**, `api` and `worker`, as HANDOFF §5 describes.
  - Postgres access goes through `JdbcClient` with hand-written SQL, and migrations through Flyway.
  - The queue uses `FOR UPDATE SKIP LOCKED` with a lease, a retry and a dead-letter state.
  - The worker runs the existing `PageAudit` with a screenshot. The report is stored as `jsonb`,
    and the screenshot as `bytea` for now (object storage later).
- **Tests use Testcontainers.** Docker Desktop must be running locally.
- **SSRF and abuse (HANDOFF §9)**, all before anything is public:
  - only `http` and `https`, on ports 80 and 443;
  - the resolved address is checked, never the string. Private, loopback, link-local, metadata,
    unique-local and IPv4-mapped addresses are rejected;
  - every browser request, redirects included, is intercepted in the worker and checked the
    same way;
  - a per-IP rate limit and a cap on concurrent browsers;
  - a hard per-audit timeout, after which the browser is killed;
  - the browser runs as a non-root user.
- **What S2 built** (details in `service/README.md`):
  - the guard refuses every special-purpose range, IPv4 wrapped in IPv6 (mapped, NAT64, 6to4,
    Teredo and others), `localhost` and `*.localhost` by name, and odd spellings of an address
    (`2130706433`, `0177.0.0.1`, `127.1`) before any lookup;
  - Chromium's request routing does not see redirect hops, so the worker fetches every request
    itself with redirects off and checks each hop. It also checks the address each fetch really
    connected to, so a rebound name's answer never reaches the page;
  - WebSockets are checked, service workers blocked, WebRTC may send no UDP, downloads refused,
    dialogs dismissed, popups closed, at most 10 redirects, and size limits;
  - the rate limit is per client in Postgres (10 per 10 minutes, cached answers free), with
    `X-Forwarded-For` read by a configured number of trusted proxies (default: not at all).
    Tightened 24 November 2026: per address 3 an hour and 10 a day, per site 5 a day, everyone together 75 a day, a cache of an
    hour, a bot check (Cloudflare Turnstile) and a cap on the request's size;
  - at most `probe.worker.max-running` audits run across all workers, `max-browsers` per worker,
    and with `probe.api.max-queued` audits waiting new ones get the contract's 429 (no new code).
- **Known gaps, closed by the egress proxy (S3):**
  - DNS rebinding: the worker sees the connected address only after the request was sent;
  - a WebSocket opened inside a dedicated worker is not seen by Playwright. Today only Chromium's
    own Local Network Access check stops it (tested);
  - connections no request interception sees: `<link rel=preconnect>` (TCP only, no request),
    WebTransport.
  **No public URL until the proxy is in place.**
- **No shared secret between the viewer and the API.** The viewer is a static site, so any
  secret in it would be public. Protection comes from the limits, the concurrency cap, the bot
  check (Turnstile: its site key is public by design, its secret key stays on the API) and
  CORS. Confirmed 22 November 2026 (HANDOFF §9 records the decision).
- History and scheduled scans come later. No user accounts in v1 (HANDOFF §14).

---

## 6. Milestones

| # | Milestone | Done when | Rough size |
|---|---|---|---|
| M1 | Report contract | `schemaVersion`; the schema validates real reports in Java tests; TypeScript types generate | 1 to 2 days |
| M2 | Fix groups | The real site's 20 failures become 2 verified groups in the JSON; a test page with grounds on both sides of the ink gets "no single fix" | 2 to 4 days |
| M3 | Screenshots | `--out` writes the report and screenshot; each finding has a box; the Action uploads both | 2 to 3 days |
| M4 | Viewer skeleton | `web/` builds; it opens a report folder and shows the overview with fix groups; its own Probe audit passes at AAA in CI | 3 to 5 days |
| M5 | Findings and detail | Tabs, filters, crops, copy fix, copy as GitHub issue | 3 to 5 days |
| M6 | Rule content and coverage | 20 axe rules plus contrast written up; coverage view | 2 to 4 days |
| M7 | Print / PDF | A client-ready PDF from the browser | 1 to 2 days |
| M8 | Decisions file | Record decisions in the viewer; the Action respects them | 3 to 4 days |
| M9 | Site view and comparison | Repeats collapsed; two runs compared | 4 to 6 days |
| M10 | CSS custom property source | Fix groups name the variable | 2 to 4 days, uncertain |

| H1 | Landing page and dashboard | `/` is the landing page; the overview leads with the five charts; the viewer is at `/view`; AAA self-audit passes | 3 to 5 days |
| H2 | Scan flow | Submit, progress, done and error states work against the mock API; `/r?id=` permalinks | 2 to 4 days |
| S1 | API, queue and worker | Locally: POST a URL, the worker scans it, GET returns the report and screenshot; Testcontainers tests | 4 to 6 days |
| S2 | SSRF and abuse defences | Every address class in HANDOFF §9 is refused, including through redirects and subresources; rate limit, concurrency cap, timeout; each with a test | 3 to 5 days |
| S3 | Deploy | Non-root container, Cloud Run API and Job, Neon, egress proxy; the viewer's scan box goes live | 3 to 5 days, needs Jordan's GCP account |

**Sizes** are guesses for focused work. Scan time with screenshots is unmeasured.

**Order:** M1 → M2 → M3 → M4 → M5. M6 and M7 can overlap with M5. Then M8, M9 and M10.
**Phase 4:** H1 and S1 in parallel, then H2 and S2 in parallel, then S3 with Jordan.

**Real-site testing continues throughout:** each milestone is checked against a few real sites,
not only test pages.

---

## 7. Repository layout

The viewer lives in this repository, decided 21 November 2026. Engine and viewer share one
contract, so a change to the report and the matching viewer change land in one PR and are
tested together.

```
AAA-Probe/
  schema/report.schema.json   the report contract: Java tests validate against it, web/ generates types from it
  service/                    the Java engine (unchanged)
  probes/                     JavaScript that runs in the scanned page (unchanged)
  web/                        the Next.js report viewer (static export)
    fixtures/                 example reports written by the engine's tests, read by the viewer's tests
```

- **CI is path-filtered:**
  - the Java workflow runs when `service/`, `probes/`, `schema/` or its own file change;
  - a new `web.yml` runs when `web/` or `schema/` change. It lints, type-checks, tests and builds, then runs
    Probe's command-line tool from the same commit against the built viewer at `--fail-on AAA`
    (`.github/scripts/self-audit.sh`; it ran the GitHub Action until that was dropped).
- **Vercel:** the project's Root Directory is `web/`, and Vercel's built-in "skip build when nothing in this folder
  changed" is on.
- **Dependabot** gains an npm entry for `/web`.
- **When to split it out:** a separate team, licence or release schedule for the frontend. None applies now.

## 8. Decisions

Defaults taken on 21 November 2026 so work can start. Each can still change.

| # | Question | Default taken |
|---|---|---|
| D1 | How the report travels with its screenshot: a folder (the report plus an image file next to it), or a single JSON file with the image embedded? | **A folder.** Smaller JSON, and the Action already uploads folders. The viewer opens folders and zips. JPEG, because Java can't write WebP without another library |
| D2 | Where the viewer runs: a public Vercel URL (reports stay in the browser), or local only (`npm run dev`) for now? | **Public static site on Vercel.** Nothing is uploaded, so it's safe, and it gives clients a link |
| D3 | Decisions on "needs a human" items as a file committed to the repo? | **Yes.** It's an audit trail with no accounts or database |
| D4 | Visual design: you design it, or I build a plain accessible first version and you restyle it? | **A plain, accessible first version** for Jordan to restyle |
| D5 | Start with M1 to M3 (engine) before the viewer, or build the viewer skeleton (M4) on today's JSON in parallel? | **M1 to M3 in parallel first**, then the viewer on the new contract |
