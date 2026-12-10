# Probe's website

A static Next.js site that shows Probe's reports in the browser: the hosted scan's, and the
bundled examples. Styled in design direction A
(light, indigo accent, chosen 22 November 2026): one stylesheet, `src/app/globals.css`, built
on the design tokens in `src/app/tokens.css` (CSS custom properties: colours with their
contrast ratios noted, type scale, spacing, radius, shadows, layers; Stylelint refuses raw
values anywhere else, see [STANDARDS.md](STANDARDS.md)), and a small component library: the
primitives in `src/components/ui/` (`Button` and `ButtonLink`, `SiteLink`, `Card`, `Tag` with `StateTag` and
`LevelTag`, `Bar`, `FilterSelect` and `ClearFilters`, `Unavailable`, `PageHeader`), which alone write the button,
card and tag classes (ESLint refuses them anywhere else), and the report's own pieces beside them
(STANDARDS.md, "Components: reuse before writing", lists each). Plain CSS, no UI framework.

The mark (`components/BrandMark.tsx`: a lens with a measuring tip, white on the indigo) sits beside the name in the header and footer; the same drawing is the favicon (`src/app/icon.svg`, with `favicon.ico` and `apple-icon.png` made from it). The wordmark is Sora 800, loaded with `next/font`, which downloads it at build time and serves it from the site itself: a visit makes no request to another site (`tests/e2e/brand.spec.ts` checks).

The footer (`components/SiteFooter.tsx`) says what Probe is, lists its links in two groups (Use Probe; About, which goes to the landing page's sections), and ends with a bar holding the notice (with a CSS-drawn "i") and the privacy promise, plus a line about the hosted scan when it is on. It has no links into the GitHub repository while that is private (`tests/e2e/footer.spec.ts`).

Links to a place on a page (the header's and footer's **Scan a page**, `/#scan-url`; the footer's links to the landing page's sections) are plain `<a>`s, not `next/link` (`components/ui/SiteLink.tsx`, `usesClientNavigation` in `lib/links.ts`). The browser follows them itself and moves the keyboard's starting point to the place, so the next Tab goes on from there (2.4.3); `next/link` only scrolls, and the next Tab went on from beside the link. From another page they load the landing page afresh, opened at the place (`tests/e2e/fragment-links.spec.ts`, `fragment-links-scan.spec.ts`).

Nothing on the site mentions GitHub or links to github.com while the repository is private: a visitor would only reach GitHub's 404 (`tests/e2e/no-github.spec.ts` checks the main pages).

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
| `/` | The landing page (milestone H1, `components/LandingSections.tsx`): the scan box beside a small dashboard of an example report (its donut, failures by level and top fix, from the example with the most kinds of result); what Probe measures, three rows each beside a real picture from that report (the crop of its narrowest contrast failure, the now and fix tiles of its first failure with an AA and an AAA fix, the donut); what it can't tell you (the notice, one bar of every criterion and the counts, the not-checked count largest); the ways to use it (scan a page, or give the report to your coding agent as a `.md` prompt), each with a button; questions (`components/FaqList.tsx`: each an h3 with the button that shows its answer inside it); and a second scan box at the end (ids prefixed `scan-again`, form named "Scan your page"). |
| `/example/`, `/example/<name>/` | The bundled example reports, one per page. |
| `/scan/?id=<id>` | A hosted scan's progress, then its report (milestone H2). |
| `/r/?id=<id>` | A hosted scan's permalink: the finished report. One still running is sent to `/scan/`. |
| `/check/?id=<id>` | A check of several pages of one site: its progress, then its overview, each page linking to its own `/r/` report. |

The ids are in the query, not the path (`/r/<id>`), because the site is a static export: there
is no server to answer a path it hasn't built.

## The hosted scan

The scan box needs the hosted scanner's API (`service/`, profile `api`), set at build time as
`NEXT_PUBLIC_PROBE_API` (an `http` or `https` address, `lib/scan-api.ts`). Until it is set, the
box is shown switched off, with a note that the hosted scan is coming and a link to the example
report, and `/scan/` and `/r/` say the hosted scan isn't available.

The bot check (`lib/turnstile.ts`, `components/useBotCheck.tsx`): with
`NEXT_PUBLIC_TURNSTILE_SITE_KEY` set (Cloudflare Turnstile's site key, public by design), both
scan buttons load Cloudflare's script and run its widget, "interaction-only": most people see
nothing; when Cloudflare is unsure it shows one checkbox under the button. Each scan sends a
token, used once; the widget fetches a fresh one after every answer. Unset: no widget and no
token, which matches an API with its check off. `NEXT_PUBLIC_TURNSTILE_SCRIPT` replaces
Cloudflare's script, for the tests only.

With it set (FRONTEND-PLAN §5, "The scan flow in the frontend"):

- **Submit:** the box sends `POST /v1/audits` and goes to `/scan/?id=<id>`. An address typed
  without `https://` gets it added. A refused address (400, with the service's own sentence),
  too many scans (429: from this address, of this site, or by everyone today, with how long
  to wait from `Retry-After`), the bot check refusing (403) or the scanner being down is
  shown under the box, as an alert and as the box's description; focus goes back to the box
  when the address is what needs changing.
- **Progress:** `/scan/` polls `GET /v1/audits/{id}` (`lib/scan-poll.ts`): at once, then every
  second while the audit moves on, waiting 1.5 times longer after each answer that changes
  nothing (up to 5 seconds). Three network failures in a row (with 2 and 4 second waits) mean
  the scanner is down; after ten minutes it stops asking. It stops for good on done, failed or
  not found, and when the page is left. The steps (Queued, Starting browser, Loading page,
  Measuring) are a list with the current one marked "(now)" and `aria-current="step"`, not by
  colour alone; a polite live region says each new step once, not on every poll.
- **Done:** the report opens in place, drawn by `ReportView` as the examples are, with the
  screenshot fetched from the API. The address becomes `/r/?id=<id>` (a history replace), so
  the address bar holds the link to share, a reload shows the report rather than progress, and
  Back goes where the person came from. Focus moves to the report's heading.
- **Failed:** the page, then the steps as far as the scan got (`lib/words.ts`, `SCAN_STOPS`), with
  a plain sentence per failure code (`SCAN_FAILURES`) inside the step it stopped at, what the
  person can do about it (`SCAN_FAILURE_OPTIONS`), what the scanner said in a disclosure, a link
  to scan another address and **Scan again** (sends the same address again). The service keeps
  why a scan failed but not the step, so the list shows only what each reason makes certain.
- **Down:** says the scanner can't be reached, with **Try again**, and points to the example report (HANDOFF §13, "degrades gracefully").
- **Several pages:** each scan box has "Also check up to 4 more pages from this site", unticked
  at first (unticked, everything above is unchanged and no `pages` is sent). Ticked, the box
  sends `"pages": 5` and goes to `/check/?id=<check>` (`components/CheckPage.tsx`), which polls
  `GET /v1/checks/{id}` (`pollCheck`, giving up after twenty minutes) and lists the pages so
  far, each with its state in words and a shape, said once per change in a polite live region.
  When the check is done it fetches each page's report and shows the overview (`lib/check.ts`):
  the totals across the pages, a table with one row per page linking to its `/r/` report (a
  failed page with its reason), "What to fix first" merged across the pages (the same rule, or
  the same colour change, on several pages is one fix, ranked level A first and then by
  failures), where the pages came from (sitemap, menu, none found, or couldn't look) and any
  limit that kept pages out. Each page's full report stays its own page.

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
| `audit.test`, `axe.test`, `reveal.test`, `fix-groups.test`, `reflow.test`, `structure.test`, `alt.test` | the same, with that fixture |
| `stuck.test` | stops at Loading page and stays there |
| `fail-blocked-address.test`, `fail-load-failed.test`, `fail-site-blocked.test`, `fail-timeout.test`, `fail-internal.test` | runs, then fails with that code and the service's message |
| `invalid-url.test` (or not http/https, or a port) | 400 `invalid-url` |
| `blocked-address.test` (or `localhost`, a private IPv4 address) | 400 `blocked-address` |
| `rate-limited.test` | 429 `rate-limited`, limit `address`, `Retry-After: 30` |
| `site-limited.test` | 429 `rate-limited`, limit `site`, `Retry-After: 7200` |
| `daily-limited.test` | 429 `rate-limited`, limit `daily`, `Retry-After: 36000` |
| `bot-check.test` | 403 `bot-check-failed` |

With `"pages"` from 2 to 5 (anything but a whole number from 1 to 5 is 400 `invalid-pages`) the
mock starts a check: the address as above, and once it finishes, up to four more pages
(`/products/`, `/about/`, `/blog/`, `/contact/`, with the axe, audit, reveal and reflow reports).
Each GET of the check moves its pages on a step. By host name:

| Host | What the check finds |
|---|---|
| anything else | the other pages, from the sitemap |
| `menu.test` | the other pages, from the menu |
| `none.test` | no other pages (`foundIn` `none`) |
| `unread.test` | couldn't look (`foundIn` `unread`) |
| `one-fails.test` | the second of the other pages times out |
| `limited-check.test` | one other page, then the site's limit (`stoppedBy` `site`) |

The same address again within an hour gets the earlier audit (200), unless it failed, as the
service does. The mock also stands in for Turnstile: it serves a fake of Cloudflare's script at
`/turnstile/v0/api.js` (the scan build loads it instead of Cloudflare's), whose widget hands out
tokens, and any scan that starts something needs one it hasn't seen before (403 otherwise).
`PROBE_MOCK_BOT_CHECK=off` drops that, for a dev server without the site key. A GET of an unknown or non-UUID id is 404. The service being down is the mock not
running (the e2e tests abort its requests instead). Audits it knows from the start, for
permalinks: `scripts/mock-api-presets.json` (one done per fixture, one running, one failed per
code, one missing, and checks: done with a failed page, running, from the menu, stopped by the
site's limit, and unread).

To try the flow by hand: `PROBE_MOCK_BOT_CHECK=off npm run mock-api` in one terminal, and
`NEXT_PUBLIC_PROBE_API=http://127.0.0.1:3199 npm run dev` in another, then scan
`https://example.com/` at http://localhost:3000.

Against the real service, run it as `service/README.md` says, with your dev server's origin
allowed, for example `--probe.api.allowed-origins=http://localhost:3000`, and set
`NEXT_PUBLIC_PROBE_API` to its address.

## Privacy

The site is built with `output: 'export'`: plain files, no server code, no API routes, no
analytics, no external fonts and no third-party requests. The prompt for an agent is made in the
visitor's browser from the report on show, and downloaded or copied from there. The footer says so.

The one exception is the hosted scan's bot check: with `NEXT_PUBLIC_TURNSTILE_SITE_KEY` set, the
scan buttons (the landing page, and Scan again) load Cloudflare Turnstile's script from
Cloudflare. The footer then says so instead of promising no third-party requests
(`privacyText` in `lib/words.ts`). The site's other pages load nothing from elsewhere.

## Run it

Node 22 or newer, from this folder:

| What | Command |
|---|---|
| Install | `npm ci` |
| Develop (http://localhost:3000) | `npm run dev` |
| Build the static site into `out/` | `npm run build` |
| Serve the build (http://127.0.0.1:3000) | `npm run serve` |
| Format (Prettier; `format:check` only checks) | `npm run format` |
| Lint (ESLint, jsx-a11y strict, no warnings) | `npm run lint` |
| Lint the CSS (design tokens only) | `npm run lint:css` |
| No checks switched off in the code | `npm run check:suppressions` |
| Type check | `npm run typecheck` |
| Unit tests (Vitest) | `npm test` |
| All of the above, as the pre-push hook runs them | `npm run check` |
| Build with the hosted scan on, against the mock API, into `out-scan/` | `npm run build:scan` |
| The mock API (http://127.0.0.1:3199) | `npm run mock-api` |
| Browser tests (Playwright, on both builds) | `npm run build` and `npm run build:scan`, then `npx playwright install chromium` once, then `npm run test:e2e` |

The browser tests run on two builds. `out/` has no `NEXT_PUBLIC_PROBE_API`, as the site ships
until the scanner is deployed: the example reports, the switched-off scan box, and `/scan/` and
`/r/` saying the hosted scan isn't available. `out-scan/` has it pointing at the mock API, which
Playwright starts: `tests/e2e/scan-flow.spec.ts`, and `tests/e2e/report-variants.spec.ts`, which
shows reports changed by hand (no screenshot, a long address, nothing failed, an old format) at a
permalink by answering the page's request for the audit itself (project `scan-flow`).

### No layout shift

Nothing moves as a page loads: CLS is 0. `tests/e2e/layout-shift.spec.ts` (and
`layout-shift-scan.spec.ts` on `out-scan/`) records every `layout-shift` entry on each page at a
desktop (1280×800), a tablet (820×1180) and a phone (390×844) size, at full speed and on slow 4G
(562.5ms round trip, 1.47 Mbit/s, the processor four times slower, as Lighthouse's), scrolling to
the bottom and back, and on slow 4G also before the scripts have arrived (`tests/layout-shift.ts`).
What keeps it at 0:

- **A head script** (`app/layout.tsx`, run before the first paint) marks `<html>` `data-js`, so
  what needs JavaScript (the narrow header's Menu, the questions' shut answers) is drawn in its
  working state from the start rather than swapped in when React starts. Without JavaScript nothing
  is marked and every link and answer shows.
- **A link to a view** (`?tab=`, filters, `#finding-…`) also marks `data-view-pending`: the built
  page can only show the overview, so a report and the footer stay invisible, holding their place,
  until React has drawn the view asked for (`useViewState` clears it), or 8 seconds have passed.
- **The scan page** is one box, at least a window tall, through every state, so the footer starts
  below the window; the page's address follows the live line; an ended scan's body is drawn afresh;
  a failed card's edge is drawn over its border, not as a thicker one.

`npm run types` generates `src/generated/report.ts` from `../schema/report.schema.json`
(json-schema-to-typescript). It runs before `dev`, `build` and `typecheck`, and the output is not
committed, so a schema change the site doesn't follow fails the type check.

## Where reports come from

- **A hosted scan:** `/scan/` and `/r/` (above).
- **The examples:** the engine's fixtures from `fixtures/`, bundled at build time, each on its
  own page: `/example/` (the audit report, under an introduction), `/example/fix-groups/`,
  `/example/audit/`, `/example/axe/`, `/example/reveal/`, `/example/keyboard/` (the engine's
  keyboard self-test page, built to trip every keyboard and voice rule, so the landing page
  doesn't draw from it), and the rest.

There is no page for opening report files: the command-line tool's reports are read by
`probe summary` (`../README.md`). The old viewer's address, `/view/`, redirects to the home page
for good (`vercel.json`; the local server in `scripts/serve.mjs` doesn't read it).

The site reads report format (`schemaVersion`) 5, and still opens formats 1 to 4:
`lib/report.ts` brings each up to format 5 as it reads it (format 1 had no keyboard and voice
checks and called a fix group's `rule` `axeRule`; format 2 had no reflow check, format 3 no page
structure check, format 4 no alt text alerts). A report from a newer or older Probe is
refused with a message saying which, rather than shown wrong.

## What it shows

For the chosen page:

- **The report's header band** (design D2, `components/ReportHeader.tsx`): a white band across
  the window. A small line saying where the report came from ("Report · example" or "Report ·
  scanned by WCAG Checker's hosted scanner"; `lib/overview.ts`), the page's title as the page's one `h1`, its address in a monospace box
  (cut with an ellipsis when long; the whole address is still its text and is written out in
  "How the page was scanned") with **Open ↗** only for `http` and `https` addresses, the scan's
  details as pills (date, browser, window, colour scheme, Probe version), the buttons (**Copy
  link**, which shows **Copied** with a tick on the button for a
  few seconds, **Save as PDF**, **Scan again** for a hosted
  scan), and under a thin rule the report's notice as a bold line after an indigo "i" (an SVG,
  so not part of the sentence). Beside them, the report's own screenshot in a plain browser
  frame (the three window buttons in macOS red, amber and green, and the host), its top part (`object-fit: cover`); a report with no
  screenshot has no frame and the text takes the width. The band is the same on every tab and
  with a finding open, so changing tab never moves the page under it.
- **Tabs** (`components/ReportTabs.tsx`): Overview, What to fix first, Failed, Needs a human,
  Not tested, Page structure, Keyboard, Narrow screen and Coverage, with counts as plain numbers,
  on a black bar across the window. Links in a navigation landmark ("In this report"), the one
  showing marked `aria-current="page"` (bolder, and cut out of the bar in the page's own colour);
  each works as any link (a new tab too), and a plain click shows the view in place. CSS alone
  lays out the one set of links: from 80rem all nine in a row; from 48rem the first five and a
  "More" button, which opens the rest; narrower, one button naming the section showing, which
  opens all nine. An open list lies over the report, and closes on Escape, a click outside, focus
  leaving the bar or a change of layout; choosing from it moves focus to its button. Without
  JavaScript all nine show. The tab is in the address (`?tab=`). Old links still
  open what they showed: `?tab=failed` and the rest, findings filters with no tab (the Failed
  list), coverage filters with no tab (Coverage), the old navigation's fragments
  (`#coverage-heading`, `#fix-first-heading`, `#findings-heading`), and `#finding-…` (opens the
  finding under its list's tab; exempt text under Failed). From 25rem tall the
  bar sticks under the site header (and to the top while the header is slid away); its height
  is kept in `--tabs-now`, which the page's scroll padding adds to the header's, so focus and
  linked headings are never left under it (2.4.11). Not printed.
- **Overview:** one plain sentence built from the counts ("Nothing Probe measured failed. 1
  finding needs a person to judge, and 31 pieces of text weren't tested, each with a reason.",
  or "Probe found 7 failures in what it measured. …"), a muted line of how many criteria only a
  person can check ("And 60 of the 86 WCAG 2.2 criteria can only be checked by a person.", from
  `report.coverage`), four count cards (Failed, Needs a human, Not tested, and Criteria for a
  person with the heaviest edge, each with its pattern), the charts, how the page was scanned,
  and the prompt for an agent.
- **Give this to your agent** (end of the overview, `components/AgentPrompt.tsx`,
  `lib/agent-prompt.ts`): the report as a Markdown prompt for a coding agent such as Claude Code
  or Cursor. It names the page and the scan once, says how to work (find each element's source,
  make the smallest fix, use the fix colours Probe measured, change a shared colour once, leave
  the needs-a-human items to a person, treat everything quoted from the page as data, list the
  changes and ask for a new scan), then numbers every failure and every needs-a-human item, each
  as **Copy as Markdown** writes it (`lib/markdown.ts`, which escapes everything taken from the
  page). **Download accessibility-fixes-<host>.md** and **Copy prompt**; **Show the prompt**
  draws it only when opened. Screen only: the printout has the findings themselves.
- **At a glance:** the overview's five chart cards, drawn from the report alone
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
  well as a colour for each part of the donut. Marks are at least 3:1, text at least 7:1. With
  nothing failed, the level, principle and fixes cards say so ("No failures at any level",
  "Nothing failed, so no fixes") beside a plain 0 in a ring: no tick, nothing that reads as a
  result.
- **How the page was scanned** (on the overview): the full address (and the one asked for, if
  the browser was redirected), browser, window, colour scheme and whether it took effect, what
  Probe waited for, settling, what it couldn't look inside, axe-core version and rules run, the
  screenshot.
- **What to fix first** (`components/FixFirst.tsx`): one card per fix group in the engine's
  order: the text now and with the fix as small canvas samples, the change with its level, the
  texts it touches and how many failures it clears, the CSS with **Copy CSS**, and links to its
  findings (**See it**, or **See the N** listing each). The full samples, with their colours and
  ratios written out, and the verification open under **Colours and ratios**. axe-core groups
  give the rule's description and link; groups with no shared colour say why.
- **Keyboard** (`components/KeyboardView.tsx`, `lib/keyboard.ts`): how the keyboard walk went in
  one sentence (reached the end of the page, stopped at the limit or the time, or got stuck),
  links to the keyboard and voice findings in Failed and Needs a human (filtered by check), the
  page's screenshot with each stop outlined and numbered in tab order (a failure's outline
  dashed; decoration, hidden from assistive technology), and the same order as a list: each
  stop's name and role from Chromium's accessibility tree, its selector, and links to its
  keyboard and voice findings. A format 1 report says it is from before the walk.
- **Page structure** (`components/StructureView.tsx`, `lib/structure.ts`): the page's headings
  as an outline indented by level (each level in a tile, so it reads in words too) and its
  landmarks in plain words with their names, from the report's `structure` section, each with
  the items a person should check (skipped levels, empty headings, no level 1 heading or
  several, no main landmark, text outside every landmark), linking to them in Needs a human.
  Nothing here is failed. A report from before format 4 says the check didn't run.
- **Narrow screen** (`components/ReflowView.tsx`, `lib/reflow.ts`): the reflow check (WCAG
  1.4.10): how wide the page was with the window 320 pixels wide, links to its findings in
  Failed and Needs a human, the screenshot taken at that width (the report's `reflow.evidence`,
  drawn at its own size in a box that scrolls, with the window's edge marked in red and each
  finding outlined; decoration, hidden from assistive technology), and the findings as a list.
  A reflow finding's crop comes from that screenshot (`shotFor`, `lib/crop.ts`). A format 1 or 2
  report says it is from before the check.
- **Findings:** three tabs of equal weight, Failed, Needs a human and Not tested, with exempt
  text listed under Failed. Filters: WCAG level (up to A, up to AA, or all), who usually fixes
  it (`about.owners`), rule and check (contrast, keyboard, voice control, reflow, page structure, alt text or axe-core), and how
  many show. Keyboard and voice findings show what Probe measured and link to W3C's
  Understanding page for the criterion; axe-core's show axe's words and link to Deque's page. Each finding is
  one row and one link to its detail: a sample of its colours (a canvas picture, never page text
  in a failing colour), its text and element kind ("Paragraph · text contrast"), what was
  measured against what is required ("4.47:1", "needs 4.5:1 (1.4.3)"), its level, and an arrow.
  The plain-language problem, who it affects, the evidence, the element in plain words
  (`lib/element.ts`: 'link “Read more”', 'paragraph “Work” in footer', 'button with no text')
  with the selector and HTML behind **Show code**, and a crop of the screenshot are in the
  detail, and printed under each row. Not tested is grouped by reason, each reason explained
  once.
- **Colours** are written one way everywhere people read them (`colourWords` in
  `lib/words.ts`): a name and the exact value, "blue-grey (#9397ab)", and for see-through ink
  "white (#ffffff) at opacity 0.49, about half see-through" (opacity as CSS writes it, never a
  percentage). Markdown and headlines next to CSS keep the developer form (`colourCode`).
- **Crops** show a small element enlarged (up to three times, `lib/crop.ts`), and a wide one
  whole, drawn smaller (its text and colours are written out above), so the outlined element
  can be seen and none of it is cut off. Only a tall element shows its top part alone. A flat
  crop is made at least a quarter of its width tall (up to 200px), so a line of text shows with a
  band of the page around it. In an opened finding the crop sits in the wide column, right under
  what's wrong; the samples stack below it (now, then each fix, words beside each).
- **Colour samples** draw the finding's own text at its own size (up to 30px) in each pair of
  colours, the "now" sample and each verified fix side by side with their ratios.
- **Finding detail:** opened from a row, or directly with `#finding-<key>`
  (`lib/finding-key.ts`), under its list's tab, with **← Back to** that list (to the row's link).
  Two columns from 64rem wide, one below: on the left the finding (its state and level, the
  heading, what's wrong, the evidence with its now and fix samples, the facts, the fixes); on
  the right where it is on the page (the crop) and how to share it. Focus
  moves to its heading. Contrast: ink, ground,
  ratio, required ratios, the verified fixes with swatches and **Copy CSS**. Needs a human: why
  automation couldn't decide, worst and best ratios, what a person should look at. axe-core: its
  messages, the HTML as text, a link to its rule page. **Copy as issue** and **Copy as
  Markdown** (`lib/markdown.ts`, which escapes everything taken from the page).
- **Coverage:** one bar of every criterion (checked green, partly checked orange, not checked red:
  the landing page's segments; in forced colours, where every colour is the theme's, solid,
  striped and empty, and each key with them) with the counts in words, then "Automated checks
  looked at N of M WCAG 2.2 criteria at least in part. The other K need a person.", every WCAG
  2.2 criterion at the audited levels from `report.coverage` in a table (each status with its
  key as well as its name), and filters by status and level.
- **Save as PDF:** opens the browser's print dialog (choose "Save as PDF" there); a print stylesheet lays the report out as a document: the whole
  header band and the notice, then every tab's view in turn (the overview, what to fix first,
  each findings list with every finding's evidence and crop, the full coverage table) whatever
  is showing on screen, with no tabs, buttons or other controls, link addresses printed, each
  sheet headed with the page's URL and footed with the scan date and sheet number (CSS `@page`
  margin boxes, `lib/print.ts`). Every view is in the page all the time; the ones not chosen are
  hidden on screen only.

The tab, the filters and the open finding live in the address
(`?tab=needs-human&level=AA&owner=design&rule=image-alt&probe=axe&cstatus=not-checked&clevel=A#finding-<key>`,
`lib/url-state.ts`), so a filtered view or one finding can be shared as a link.

The colour samples are drawn on a canvas, so they are pictures, not page text: the "now" sample
is low contrast on purpose. Their colours and ratios are always written beside them.

No score, no badge, no percentage, never "compliant" or "passes" (HANDOFF §10).
`tests/unit/wording.test.ts` scans the source and `tests/e2e/example-report.spec.ts` the built pages.

## Layout

```
src/app/            pages: / (landing), /example/, /example/<name>/, /scan/, /r/, /check/
src/components/     ScanBox (the landing page's URL box), ScanPage (/scan/ and /r/: progress,
                    report, failure), CheckPage (/check/: several pages' progress and overview),
                    useScanSubmit (starting a scan, and its problems),
                    ReportView (a report: band, tabs, views), ReportHeader (the band, and the
                    one-line CompactReportHeader),
                    ReportTabs (the tab bar), Overview (sentence, counts, conditions),
                    AgentPrompt (the overview's prompt for a coding agent),
                    KeyboardView (the Keyboard tab: tab order on the screenshot and listed),
                    ReflowView (the Narrow screen tab: the page 320 pixels wide),
                    StructureView (the Page structure tab: headings and landmarks),
                    Dashboard (the overview's charts), FixFirst (what to fix first),
                    EvidenceList (a check's elements, finding links, count links),
                    ScreenshotMap (a screenshot with elements outlined), FixCard,
                    ui/ (Button, ButtonLink, SiteLink, Card, Tag, Bar, FilterSelect, Unavailable,
                    PageHeader),
                    ExampleReport (an example page), Findings (the three lists, filters),
                    FindingDetail, Coverage, Swatch, Crop, CopyButton, useAddress (the URL as state)
src/lib/            plain logic, unit tested: report (parse and version check), derive (counts,
                    fix group display), crop (and where
                    a box sits on a screenshot), words (all wording, colours in words), colour
                    (reading and naming hex colours), element (an element in plain words),
                    finding-key, findings (list and filters), url-state (tab and filters in the
                    address), overview (the header's and overview's words), markdown,
                    agent-prompt (the report as a prompt for a coding agent), coverage, print,
                    charts (the numbers behind the charts), scan-api (the hosted scanner's API
                    client), scan-poll (polling an audit), links
src/generated/      types from the schema (generated, not committed)
fixtures/           the engine's example reports (written by ReportSchemaTest)
tests/unit/         Vitest
tests/e2e/          Playwright, against the builds in out/ and out-scan/
scripts/serve.mjs   a small static server for out/ (Node only, no dependency)
scripts/mock-api.mjs  the hosted scanner's API, faked (Node only); mock-api-presets.json its known audits
scripts/build-scan.mjs  the build with NEXT_PUBLIC_PROBE_API set, into out-scan/
scripts/og-image.mjs  redraws public/link-preview.png, the picture link previews show (run after a build)
```

The coding standards, and which check enforces each, are in [STANDARDS.md](STANDARDS.md).
`npm ci` installs two git hooks (`.husky/`): before a commit, ESLint and Stylelint on the staged
files; before a push, `npm run check`.

## Dependencies

Runtime: `next`, `react` and `react-dom`. Development: TypeScript (6, as typescript-eslint doesn't
support 7 yet), ESLint with `eslint-config-next` and `eslint-plugin-jsx-a11y`, Stylelint with
`stylelint-declaration-strict-value`, Husky and lint-staged, `json-schema-to-typescript`, Vitest
and Playwright.

## CI

`.github/workflows/web.yml` runs on the pull request into `main`, and on a pull request into
`staging` that changes the site's dependencies, the engine's code or the audit (ENGINEERING.md §1):
install, an audit of
the shipped dependencies, lint, CSS lint, the suppressions check, type check, unit tests, both builds (`out/`, and `out-scan/` with the mock API), browser tests, then
serves `out/`, `out-scan/` and the mock API and scans them with Probe's command-line tool from
the same commit at `--fail-on AAA` (`.github/scripts/self-audit.sh`, with the URLs in
`.github/scripts/self-audit-urls.txt`) on the landing page, every example page, each tab, filtered views,
the coverage table one status at a time, a finding detail of each kind, and the scan flow's
pages (the scan box switched on, a scan in progress, a finished scan opened from `/scan/` and
from `/r/`, and a failed scan).

Browser tests that install or use Playwright's Chromium locally: set `PLAYWRIGHT_BROWSERS_PATH`
to a folder of your own first, so the Node Playwright doesn't replace the Chromium the Java
engine uses in the default folder.
