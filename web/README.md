# Probe report viewer

A static Next.js site that opens Probe's reports in the browser. First version (milestone M4 in
`FRONTEND-PLAN.md`): plain and accessible, meant to be restyled.

## Pages

| Address | What |
|---|---|
| `/` | The landing page (milestone H1): the scan box, what Probe measures, what it can't tell you (the notice and the coverage numbers), and the ways to use it. |
| `/view/` | The report viewer: open a report, a folder or the Action's `.zip`. |
| `/example/`, `/example/<name>/` | The viewer with the bundled example reports open. |

The scan box needs the hosted scanner's API, set at build time as `NEXT_PUBLIC_PROBE_API` (an
`http` or `https` address, `lib/scan-api.ts`). Until it is set, the box is shown switched off,
with a note that the hosted scan is coming and links to the example report and the GitHub
Action. Submitting a scan is milestone H2.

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
| Browser tests (Playwright, on the build) | `npm run build`, then `npx playwright install chromium` once, then `npm run test:e2e` |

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

- **At a glance:** the overview leads with five charts, drawn from the report alone
  (`lib/charts.ts`, `components/Dashboard.tsx`): what was measured (Failed, Needs a human and
  Not tested as one bar), failures by level (each failure once, at the lowest level it falls
  short of, as the level filter), failures by WCAG principle (each failure once, under the
  principle of the first criterion in its `about.criteria`; the chart says so), the fixes that
  clear the most failures (most first, up to five; groups with no single fix are counted
  beside it), and coverage (checked, partly checked and not checked; obsolete left out). Plain
  HTML and CSS, no chart library: each has a heading, its numbers printed beside the bars, a
  `<details>` with a real `<table>` of the same numbers (opened when printing), and a pattern as
  well as a colour for each part of a stacked bar. Bars are at least 3:1, text at least 7:1.
- **Overview:** the URL, scan date, the report's notice, how the page was scanned (browser,
  window, colour scheme and whether it took effect, what Probe waited for, settling, what it
  couldn't look inside, axe-core version and rules run, the screenshot), three equal counts
  (Failed, Needs a human, Not tested), and **What to fix first**: each fix group in the engine's
  order, with before and after colour samples and the measured ratios for contrast, or axe-core's
  rule, description and link for axe groups. Groups with no shared colour say why.
- **Findings:** three tabs of equal weight, Failed, Needs a human and Not tested (WAI-ARIA tabs:
  one tab stop, arrow keys, Home and End), with exempt text listed under them. Filters: WCAG
  level (up to A, up to AA, or all), who usually fixes it (`about.owners`), rule and check
  (contrast or axe-core). Each row has the plain-language problem, who it affects, the evidence,
  the selector and a crop of the screenshot with the element outlined. Not tested is grouped by
  reason, each reason explained once.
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
src/app/            pages: / (landing), /view/, /example/, /example/<name>/
src/components/     ScanBox (the landing page's URL box), Dashboard (the overview's charts),
                    Viewer (state), OpenPanel, ReportView (overview), Findings (tabs, filters),
                    FindingDetail, Coverage, Swatch, Crop, CopyButton, useAddress (the URL as state),
                    DecisionControl (one finding's decision), DecisionsPanel (counts, download)
src/lib/            plain logic, unit tested: report (parse and version check), files (pairing
                    files into pages, zips), derive (counts, fix group display), crop, words,
                    finding-key, findings (list and filters), url-state, markdown, coverage, print,
                    charts (the numbers behind the charts), scan-api, links,
                    decisions (read, merge, write, apply), decision-store (shared state)
src/generated/      types from the schema (generated, not committed)
fixtures/           the engine's example reports (written by ReportSchemaTest)
tests/unit/         Vitest
tests/e2e/          Playwright, against the build in out/
scripts/serve.mjs   a small static server for out/ (Node only, no dependency)
```

## Dependencies

Runtime: `next`, `react`, `react-dom`, and `fflate` (unzipping the Action's artifact in the
browser; small, no dependencies). Development: TypeScript (6, as typescript-eslint doesn't
support 7 yet), ESLint with `eslint-config-next`, `json-schema-to-typescript`, Vitest and
Playwright.

## CI

`.github/workflows/web.yml` runs on changes to `web/`, `schema/` or itself: install, lint, type
check, unit tests, build, browser tests, then serves `out/` and runs the Probe Action from the
same commit at `fail-on: AAA` on the landing page, the viewer's start page, every example page, each tab, filtered views,
the coverage table one status at a time, and a finding detail of each kind.

Browser tests that install or use Playwright's Chromium locally: set `PLAYWRIGHT_BROWSERS_PATH`
to a folder of your own first, so the Node Playwright doesn't replace the Chromium the Java
engine uses in the default folder.
