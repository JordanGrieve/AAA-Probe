# Probe report viewer

A static Next.js site that opens Probe's reports in the browser. Styled in design direction A
(light, indigo accent, chosen 22 November 2026): one stylesheet, `src/app/globals.css`, built
on CSS custom properties (its section 1, "Tokens": colours with their contrast ratios noted,
type scale, spacing, radius, shadows), and a few shared pieces in `src/components/Ui.tsx`
(`Card`, `Pill` for counts, `PageHeader`) with button classes (`.button`, `.button-primary`,
`.button-small`, `.button-large`). Plain CSS, no UI framework.

The mark (`components/BrandMark.tsx`: a lens with a measuring tip, white on the indigo) sits beside the name in the header and footer; the same drawing is the favicon (`src/app/icon.svg`, with `favicon.ico` and `apple-icon.png` made from it). The wordmark is Sora 800, loaded with `next/font`, which downloads it at build time and serves it from the site itself: a visit makes no request to another site (`tests/e2e/brand.spec.ts` checks).

The site header (`components/SiteNav.tsx`) marks the link for the page you are on
(`aria-current="page"`: bolder, in the accent, with a bar under it). It sticks to the top at
every width, sliding away as the page scrolls down and back as soon as it scrolls up
(`components/HeaderScroll.tsx`); it always shows at the top of the page, while the menu is open,
and when focus is inside it. `scroll-padding-top` (from its measured height) keeps what a link
or focus scrolls to clear of it (2.4.11, 2.4.12). On a window under 25rem tall it scrolls away
with the page instead (`tests/e2e/header-scroll.spec.ts`).
Below 48rem the links fold behind a "Menu" button (a disclosure with `aria-expanded` and `aria-controls`). Open, they fill the window, sliding in from the right (not with reduced motion: the site-wide rule turns transitions off, 2.3.3), and the page behind is inert and doesn't scroll. The button stays on top to close it; Escape closes it and puts focus back on the button, and choosing a link or widening the window closes it too. The slide starts only once the button is used, so nothing moves as a page loads. Until the page's JavaScript runs the links show as they are, so nothing is out of reach without it (`tests/e2e/menu.spec.ts`).

## Pages

| Address | What |
|---|---|
| `/` | The landing page (milestone H1, `components/LandingSections.tsx`): the scan box beside a small dashboard of an example report (its donut, failures by level and top fix, from the example with the most kinds of result); what Probe measures, three rows each beside a real picture from that report (the crop of its narrowest contrast failure, the now and fix tiles of its first failure with an AA and an AAA fix, the donut); what it can't tell you (the notice, one bar of every criterion and the counts, the not-checked count largest); the ways to use it, each with a button and the Action's step to copy; questions; and a second scan box at the end (ids prefixed `scan-again`, form named "Scan your page"). |
| `/view/` | The report viewer: open a report, a folder or the Action's `.zip`. |
| `/example/`, `/example/<name>/` | The viewer with the bundled example reports open. |
| `/scan/?id=<id>` | A hosted scan's progress, then its report (milestone H2). |
| `/r/?id=<id>` | A hosted scan's permalink: the finished report. One still running is sent to `/scan/`. |

The ids are in the query, not the path (`/r/<id>`), because the site is a static export: there
is no server to answer a path it hasn't built.

## The hosted scan

The scan box needs the hosted scanner's API (`service/`, profile `api`), set at build time as
`NEXT_PUBLIC_PROBE_API` (an `http` or `https` address, `lib/scan-api.ts`). Until it is set, the
box is shown switched off, with a note that the hosted scan is coming and links to the example
report and the GitHub Action, and `/scan/` and `/r/` say the hosted scan isn't available.

With it set (FRONTEND-PLAN §5, "The scan flow in the frontend"):

- **Submit:** the box sends `POST /v1/audits` and goes to `/scan/?id=<id>`. An address typed
  without `https://` gets it added. A refused address (400, with the service's own sentence),
  too many scans (429, with how long to wait from `Retry-After`) or the scanner being down is
  shown under the box, as an alert and as the box's description; focus goes back to the box
  when the address is what needs changing.
- **Progress:** `/scan/` polls `GET /v1/audits/{id}` (`lib/scan-poll.ts`): at once, then every
  second while the audit moves on, waiting 1.5 times longer after each answer that changes
  nothing (up to 5 seconds). Three network failures in a row (with 2 and 4 second waits) mean
  the scanner is down; after ten minutes it stops asking. It stops for good on done, failed or
  not found, and when the page is left. The steps (Queued, Starting browser, Loading page,
  Measuring) are a list with the current one marked "(now)" and `aria-current="step"`, not by
  colour alone; a polite live region says each new step once, not on every poll.
- **Done:** the report opens in place, drawn by the viewer's own `ReportView`, with the
  screenshot fetched from the API. The address becomes `/r/?id=<id>` (a history replace), so
  the address bar holds the link to share, a reload shows the report rather than progress, and
  Back goes where the person came from. Focus moves to the report's heading.
- **Failed:** a plain sentence per failure code (`lib/words.ts`, `SCAN_FAILURES`), what the
  scanner said, **Scan again** (sends the same address again) and a link to scan another.
- **Down:** says the scanner can't be reached, and points to the GitHub Action and to opening
  a report file (HANDOFF §13, "degrades gracefully").

### The mock API

`scripts/mock-api.mjs` stands in for the Java service, so the scan flow runs without Postgres,
Docker or a browser. It answers like `service/src/main/java/dev/probe/api/AuditController.java`:
the same paths, status codes, field names, error bodies and CORS rules (the allowed origins only;
any other gets 403). Reports and screenshots are the fixtures in `fixtures/`. Each GET of an
audit moves it one step on, so every stage is seen however fast the page polls.

```bash
npm run mock-api                                 # http://127.0.0.1:3199
PROBE_MOCK_ORIGINS=http://localhost:3002 node scripts/mock-api.mjs 3199   # other origins
```

Default origins: `http://localhost:3000`, `http://127.0.0.1:3000`, `http://127.0.0.1:3101` (the
e2e tests) and `http://127.0.0.1:8001` (CI's Probe run). The submitted address's host name picks
what happens:

| Host | What the mock does |
|---|---|
| anything else | queued, each stage, then done with the fix-groups report |
| `audit.test`, `axe.test`, `reveal.test`, `fix-groups.test` | the same, with that fixture |
| `stuck.test` | stops at Loading page and stays there |
| `fail-blocked-address.test`, `fail-load-failed.test`, `fail-timeout.test`, `fail-internal.test` | runs, then fails with that code and the service's message |
| `invalid-url.test` (or not http/https, or a port) | 400 `invalid-url` |
| `blocked-address.test` (or `localhost`, a private IPv4 address) | 400 `blocked-address` |
| `rate-limited.test` | 429 `rate-limited`, `Retry-After: 30` |

The same address again within ten minutes gets the earlier audit (200), unless it failed, as the
service does. A GET of an unknown or non-UUID id is 404. The service being down is the mock not
running (the e2e tests abort its requests instead). Audits it knows from the start, for
permalinks: `scripts/mock-api-presets.json` (one done per fixture, one running, one failed per
code, one missing).

To try the flow by hand: `npm run mock-api` in one terminal, and
`NEXT_PUBLIC_PROBE_API=http://127.0.0.1:3199 npm run dev` in another, then scan
`https://example.com/` at http://localhost:3000.

Against the real service, run it as `service/README.md` says, with your dev server's origin
allowed, for example `--probe.api.allowed-origins=http://localhost:3000`, and set
`NEXT_PUBLIC_PROBE_API` to its address.

## Privacy

Everything happens in the visitor's browser. Files are read with the File API, a `.zip` is
opened in JavaScript, and screenshots are shown from object URLs. The site is built with
`output: 'export'`: plain files, no server code, no API routes, no analytics, no external fonts
and no third-party requests. Nothing that is opened leaves the computer. The page says so.

## Run it

Node 22 or newer, from this folder:

| What | Command |
|---|---|
| Install | `npm ci` |
| Develop (http://localhost:3000) | `npm run dev` |
| Build the static site into `out/` | `npm run build` |
| Serve the build (http://127.0.0.1:3000) | `npm run serve` |
| Lint | `npm run lint` |
| Type check | `npm run typecheck` |
| Unit tests (Vitest) | `npm test` |
| Build with the hosted scan on, against the mock API, into `out-scan/` | `npm run build:scan` |
| The mock API (http://127.0.0.1:3199) | `npm run mock-api` |
| Browser tests (Playwright, on both builds) | `npm run build` and `npm run build:scan`, then `npx playwright install chromium` once, then `npm run test:e2e` |

The browser tests run on two builds. `out/` has no `NEXT_PUBLIC_PROBE_API`, as the site ships
until the scanner is deployed: the viewer, the switched-off scan box, and `/scan/` and `/r/`
saying the hosted scan isn't available. `out-scan/` has it pointing at the mock API, which
Playwright starts: `tests/e2e/scan-flow.spec.ts` (project `scan-flow`).

`npm run types` generates `src/generated/report.ts` from `../schema/report.schema.json`, and
`src/generated/decisions.ts` from `../schema/decisions.schema.json` (json-schema-to-typescript). It runs before `dev`, `build` and `typecheck`, and the output is not
committed, so a schema change the viewer doesn't follow fails the type check.

## Opening reports

- **Files:** a report (`.json`) and the screenshot it names in `evidence.file` (`.jpg`). Without
  the screenshot the report still opens; the crops say the image is missing.
- **A folder:** the GitHub Action's results folder (`page-001.json`, `page-001.jpg`, `.url`,
  `.exit`, `.err` per page). Pages whose scan failed are listed as "Not scanned" with the exit
  code and the error.
- **A `.zip`:** the Action's artifact as GitHub downloads it, with or without a folder inside.
- **Drag and drop** any of these onto the drop area. The two file inputs do the same from the
  keyboard.
- **The example:** "View an example report" loads the engine's fixtures from `fixtures/`, bundled
  at build time. Each also has its own page: `/example/` (fix groups), `/example/audit/`,
  `/example/axe/`, `/example/reveal/`.

The viewer reads report format (`schemaVersion`) 1. A report from a newer or older Probe is
refused with a message saying which, rather than shown wrong.

## What it shows

For the chosen page:

- **The report's frame:** a header (the report's title, its address, date, browser, window and
  scheme, **Copy link** for the examples and hosted scans, **Print or save as PDF**, and **Scan
  again** for a hosted scan), the report's notice, and its own navigation
  (`components/ReportNav.tsx`): Overview, What to fix first, Failed, Needs a human and Not
  tested with their counts (the three also choose that tab), Coverage, then Scan another page
  and Open a report file. The link for the part of the report on screen is marked
  (`aria-current="location"`, `lib/sections.ts`); in the findings, the open tab's. A sticky
  sidebar from 64rem wide; above the report on narrower windows as tiles in even columns (one
  at 320px), so nothing scrolls sideways. Not printed.
- **At a glance:** the overview leads with five chart cards, drawn from the report alone
  (`lib/charts.ts`, `components/Dashboard.tsx`): what was measured (Failed, Needs a human and
  Not tested as a donut with the total in the middle: counts only, never a share), failures by level (each failure once, at the lowest level it falls
  short of, as the level filter), failures by WCAG principle (each failure once, under the
  principle of the first criterion in its `about.criteria`; the chart says so), the fixes that
  clear the most failures (most first, up to five, as cards: before and after samples, the
  change, what it touches from the group's own findings, such as the page's texts or "2
  images", and how many failures it clears; groups with no single fix are counted beside it),
  and coverage (checked, partly checked and not checked; obsolete left out). Plain SVG, HTML
  and CSS, no chart library: each has a heading, its numbers printed beside the drawing, a
  `<details>` with a real `<table>` of the same numbers (opened when printing), and a pattern as
  well as a colour for each part of the donut. Marks are at least 3:1, text at least 7:1.
- **Overview:** the URL, scan date, the report's notice, how the page was scanned (browser,
  window, colour scheme and whether it took effect, what Probe waited for, settling, what it
  couldn't look inside, axe-core version and rules run, the screenshot), and **What to fix first**: each fix group in the engine's
  order, with before and after colour samples and the measured ratios for contrast, or axe-core's
  rule, description and link for axe groups. Groups with no shared colour say why.
- **Findings:** three tabs of equal weight, Failed, Needs a human and Not tested (WAI-ARIA tabs:
  one tab stop, arrow keys, Home and End), with exempt text listed under them. Filters: WCAG
  level (up to A, up to AA, or all), who usually fixes it (`about.owners`), rule and check
  (contrast or axe-core). Each row has the plain-language problem, who it affects, the evidence,
  the element in plain words (`lib/element.ts`: 'link “Read more”', 'paragraph “Work” in
  footer', 'button with no text') with the selector and HTML behind **Show code**, and a crop
  of the screenshot with the element outlined. Not tested is grouped by reason, each reason
  explained once.
- **Colours** are written one way everywhere people read them (`colourWords` in
  `lib/words.ts`): a name and the exact value, "blue-grey (#9397ab)", and for see-through ink
  "white (#ffffff) at opacity 0.49, about half see-through" (opacity as CSS writes it, never a
  percentage). Markdown and headlines next to CSS keep the developer form (`colourCode`).
- **Crops** show a small element enlarged (up to three times, `lib/crop.ts`), and a wide one
  whole, drawn smaller (its text and colours are written out above), so the outlined element
  can be seen and none of it is cut off. Only a tall element shows its top part alone.
- **Colour samples** draw the finding's own text at its own size (up to 30px) in each pair of
  colours, the "now" sample and each verified fix side by side with their ratios.
- **Finding detail:** opened from a row's Details link, or directly with
  `#finding-<key>` (`lib/finding-key.ts`). Focus moves to its heading. Contrast: ink, ground,
  ratio, required ratios, the verified fixes with swatches and **Copy CSS**. Needs a human: why
  automation couldn't decide, worst and best ratios, what a person should look at. axe-core: its
  messages, the HTML as text, a link to its rule page. **Copy as GitHub issue** and **Copy as
  Markdown** (`lib/markdown.ts`, which escapes everything taken from the page). The component
  takes an `actions` prop, rendered after the evidence, for controls such as recording a decision.
- **Coverage:** every WCAG 2.2 criterion at the audited levels from `report.coverage`, led by
  "Automated checks looked at N of M WCAG 2.2 criteria at least in part. The other K need a
  person." Filters by status and level.
- **Print or save as PDF:** a print stylesheet lays the report out as a document: every tab's
  findings in turn whatever is showing on screen, crops, the full coverage table, no controls,
  link addresses printed, each sheet headed with the page's URL and footed with the scan date
  and sheet number (CSS `@page` margin boxes, `lib/print.ts`).

The tab, the filters and the open finding live in the address
(`?tab=needs-human&level=AA&owner=design&rule=image-alt&probe=axe&cstatus=not-checked&clevel=A#finding-<key>`,
`lib/url-state.ts`), so a filtered view or one finding can be shared as a link.

- **Your decisions:** each failed and needs-a-human finding has a "Record a decision" form: a
  decision (false positive or not applicable for a failure; meets, doesn't meet or not
  applicable for a needs-a-human item), a required note and an optional name. Decisions are kept
  in this browser's localStorage, per page URL, until you download them as
  `probe-decisions.json` (the "Your decisions" panel). Open that file with the reports, or on its
  own after them, to see and change the decisions already made; a renamed download such as
  `probe-decisions (1).json` is recognised too. Beside the counts: how many needs-a-human items
  are decided and open, and how many failures your decisions dismissed (still counted in Failed
  and still listed). A decision whose element changed is flagged "Re-check", and decisions
  matching nothing on the page are listed as "No longer found". The rules match the GitHub
  Action's (`../README.md`, Decisions).

The colour samples are drawn on a canvas, so they are pictures, not page text: the "now" sample
is low contrast on purpose. Their colours and ratios are always written beside them.

No score, no badge, no percentage, never "compliant" or "passes" (HANDOFF §10).
`tests/unit/wording.test.ts` scans the source and `tests/e2e/viewer.spec.ts` the built pages.

## Layout

```
src/app/            pages: / (landing), /view/, /example/, /example/<name>/, /scan/, /r/
src/components/     ScanBox (the landing page's URL box), ScanPage (/scan/ and /r/: progress,
                    report, failure), useScanSubmit (starting a scan, and its problems),
                    Dashboard (the overview's charts), ReportNav (the report's navigation),
                    Ui (Card, Pill, PageHeader),
                    Viewer (state), OpenPanel, ReportView (overview), Findings (tabs, filters),
                    FindingDetail, Coverage, Swatch, Crop, CopyButton, useAddress (the URL as state),
                    DecisionControl (one finding's decision), DecisionsPanel (counts, download)
src/lib/            plain logic, unit tested: report (parse and version check), files (pairing
                    files into pages, zips), derive (counts, fix group display), crop, words
                    (all wording, colours in words), element (an element in plain words),
                    finding-key, findings (list and filters), url-state, markdown, coverage, print,
                    charts (the numbers behind the charts), scan-api (the hosted scanner's API
                    client), scan-poll (polling an audit), links,
                    decisions (read, merge, write, apply), decision-store (shared state)
src/generated/      types from the schema (generated, not committed)
fixtures/           the engine's example reports (written by ReportSchemaTest)
tests/unit/         Vitest
tests/e2e/          Playwright, against the builds in out/ and out-scan/
scripts/serve.mjs   a small static server for out/ (Node only, no dependency)
scripts/mock-api.mjs  the hosted scanner's API, faked (Node only); mock-api-presets.json its known audits
scripts/build-scan.mjs  the build with NEXT_PUBLIC_PROBE_API set, into out-scan/
```

## Dependencies

Runtime: `next`, `react`, `react-dom`, and `fflate` (unzipping the Action's artifact in the
browser; small, no dependencies). Development: TypeScript (6, as typescript-eslint doesn't
support 7 yet), ESLint with `eslint-config-next`, `json-schema-to-typescript`, Vitest and
Playwright.

## CI

`.github/workflows/web.yml` runs on changes to `web/`, `schema/` or itself: install, lint, type
check, unit tests, both builds (`out/`, and `out-scan/` with the mock API), browser tests, then
serves `out/`, `out-scan/` and the mock API and runs the Probe Action from the
same commit at `fail-on: AAA` on the landing page, the viewer's start page, every example page, each tab, filtered views,
the coverage table one status at a time, a finding detail of each kind, and the scan flow's
pages (the scan box switched on, a scan in progress, a finished scan opened from `/scan/` and
from `/r/`, and a failed scan).

Browser tests that install or use Playwright's Chromium locally: set `PLAYWRIGHT_BROWSERS_PATH`
to a folder of your own first, so the Node Playwright doesn't replace the Chromium the Java
engine uses in the default folder.
