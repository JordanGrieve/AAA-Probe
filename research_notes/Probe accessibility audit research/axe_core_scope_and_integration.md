# axe-core: scope, limits, Python/Playwright integration and licence (state as of 15 November 2026)

Reading notes for the report writer:
- "Verified" below means I read it on the primary page during this research (GitHub raw files on the `develop` branch, PyPI JSON, W3C, Mozilla, Deque). Source files were read through a summarising fetch tool, so exact code lines should be re-checked before being quoted as code.
- Anything I derived myself (counts by tag, percentages of WCAG) is under "Inferences" and labelled as derived.
- Anything I could not confirm is under "Gaps".

## 1. Version, release cadence, rule counts, tags, WCAG 2.2 and AAA coverage, rules disabled by default

### Takeaway
The current release is axe-core 4.14.0 (GitHub release dated 5 October 2026), shipping 105 documented rules of which 15 are off by default (the one WCAG 2.2 rule, all 3 AAA rules, 6 experimental, 5 deprecated). axe-core has exactly three AAA rules (1.4.6 contrast, 2.4.9 link purpose, 2.2.4/3.2.5 meta refresh), one WCAG 2.2 rule (target-size, 2.5.8), and no rule for 2.5.5 (44px), so almost all of WCAG 2.2 AAA is outside its scope.

### Cited Findings
- Releases listed on GitHub (page shows day and month only): 4.14.0 on 05 Oct, 4.13.0 on 05 Aug, 4.12.1 on 10 Jun, 4.12.0 on 01 Jun, 4.11.4 on 28 Apr, 4.11.3 on 13 Apr, 4.11.2 on 31 Mar, 4.11.1 on 06 Jan, 4.11.0 on 09 Oct, 4.10.3 on 05 Mar. — [axe-core releases](https://github.com/dequelabs/axe-core/releases)
- The years for the 2026 releases are corroborated by a third-party wrapper that versions itself to axe-core: its 4.11.3 was uploaded 2026-04-17, 4.11.4 on 2026-05-09, 4.12.0 on 2026-06-05, 4.12.1 on 2026-06-12, 4.13.0 on 2026-08-07, 4.14.0 on 2026-10-13. — [pytest-playwright-axe on PyPI](https://pypi.org/pypi/pytest-playwright-axe/json)
- 4.14.0 changes: EN 301 549 v4 tags added to target-size, Azerbaijani locale added, and `label-content-name-mismatch` (SC 2.5.3) enabled by default; bug fixes across aria-allowed-attr, aria-hidden-focus, aria-required-children, color-contrast and others. — [axe-core releases](https://github.com/dequelabs/axe-core/releases)
- 4.13.0 changes: `aria-actions` allowed, `role="image"` treated like `role="img"`, Swedish locale, `sectionheader`/`sectionfooter` roles, support for ARIA element internals; fixes for false positives in aria-allowed-role, aria-prohibited-attr and color-contrast. — [axe-core releases](https://github.com/dequelabs/axe-core/releases)
- Stated cadence: a new minor release every 3 to 5 months, with security updates for minor lines up to 18 months old. — [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)
- Rule counts in the 4.14 rule list (105 total): WCAG 2.0 A and AA 60; WCAG 2.1 A and AA 3; WCAG 2.2 A and AA 1; Best Practices 27; WCAG 2.x AAA 3; Experimental 6; Deprecated 5. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- The same document says the WCAG 2.2 section, the AAA section, the experimental section and the deprecated section are disabled by default (deprecated rules are due for removal in the next major release). — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- `target-size` rule definition has `"enabled": false`, tags `cat.sensory-and-visual-cues, wcag22aa, wcag258, EN-301-549v4, EN-9.2.5.8`, matcher `widget-not-inline-matches`, and passes if either check `target-size` or `target-offset` passes. — [lib/rules/target-size.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/rules/target-size.json)
- The three AAA rules: `color-contrast-enhanced` (wcag2aaa, wcag146, ACT 09o5cg), `identical-links-same-purpose` (wcag2aaa, wcag249), `meta-refresh-no-exceptions` (wcag2aaa, wcag224, wcag325). — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- The three WCAG 2.1 rules: `autocomplete-valid` (wcag21aa, 1.3.5), `avoid-inline-spacing` (wcag21aa, 1.4.12), `label-content-name-mismatch` (wcag21a, 2.5.3). — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- Experimental rules: `css-orientation-lock` (1.3.4), `focus-order-semantics`, `hidden-content` (review-item), `p-as-heading` (1.3.1), `table-fake-caption` (1.3.1), `td-has-header` (1.3.1). Deprecated rules: `aria-roledescription`, `audio-caption` (1.2.1), `duplicate-id`, `duplicate-id-active` (both 4.1.1, tagged `wcag2a-obsolete`), `landmark-complementary-is-top-level`. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- Best-practice rules relevant to Probe's own probes: `heading-order` (moderate), `empty-heading`, `page-has-heading-one`, `region`, the landmark-* family, `tabindex`, `accesskeys`, `frame-tested` (critical, tagged `review-item`). — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- Tag vocabulary: levels `wcag2a`, `wcag2aa`, `wcag2aaa`, `wcag21a`, `wcag21aa`, `wcag22aa`, `wcag2a-obsolete`; per-criterion `wcag###`; `best-practice`; `ACT`; `section508` and `section508.*.*`; `TTv5` and `TT*.*`; `EN-301-549`, `EN-301-549v4`, `EN-9.*`; `RGAAv4` and `RGAA-*`; `experimental`; 13 categories `cat.aria, cat.color, cat.forms, cat.keyboard, cat.language, cat.name-role-value, cat.parsing, cat.semantics, cat.sensory-and-visual-cues, cat.structure, cat.tables, cat.text-alternatives, cat.time-and-media`. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- 18 community locales are listed (Azerbaijani, Basque, Chinese Simplified and Traditional, Danish, Dutch, French, German, Greek, Hebrew, Italian, Japanese, Korean, Norwegian Bokmal, Polish, Brazilian Portuguese, Spanish, Swedish); they may lag a release. — [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)

### Inferences
- Derived by counting tags in the rule table (not a figure Deque publishes): `wcag2a` 62 rules (57 default plus 3 experimental and 2 deprecated); `wcag2aa` 3 (`color-contrast`, `meta-viewport`, `valid-lang`); `wcag21a` 1; `wcag21aa` 3 (2 default plus experimental `css-orientation-lock`); `wcag22aa` 1; `wcag2aaa` 3; `wcag2a-obsolete` 2; `best-practice` 30 (27 plus 2 experimental and 1 deprecated); `experimental` 6; `deprecated` 5; `review-item` 2.
- Derived: on by default is 90 rules (60 + 3 + 27), assuming every rule in those three sections is enabled; off by default is 15. With `runOnly` tags `wcag2a, wcag2aa, wcag21a, wcag21aa` and no best practices, about 63 rules run.
- Derived: distinct A/AA success criteria that have at least one default-enabled rule: 1.1.1, 1.2.2, 1.3.1, 1.3.5, 1.4.1, 1.4.2, 1.4.3, 1.4.4, 1.4.12, 2.1.1, 2.2.1, 2.2.2, 2.4.1, 2.4.2, 2.4.4, 2.5.3, 3.1.1, 3.1.2, 3.3.2, 4.1.2. That is 20 criteria; 2.5.8 (opt-in) makes 21 and 1.3.4 (experimental) makes 22. WCAG 2.2 has 55 A/AA criteria (my own count from the standard, not from a fetched source), so roughly 36 to 40 percent of A/AA criteria are touched, and "touched" means one or a few failure patterns per criterion, never the whole criterion.
- Derived: AAA criteria touched are 1.4.6, 2.4.9, 2.2.4, 3.2.5, plus 2.1.3 which appears only as a secondary tag on `scrollable-region-focusable`. That is 5 of the 31 AAA criteria in WCAG 2.2 (my own count), and none of them is fully tested.
- There is no `wcag255` tag anywhere in the rule list, so axe-core has no 2.5.5 (44px) rule. Nothing either for 1.4.8, 1.4.10 reflow, 1.4.11 non-text contrast, 1.4.13, 2.4.7, 2.4.11 to 2.4.13 focus appearance and obscuring, 2.5.7, 3.2.6, 3.3.7 to 3.3.9. This confirms Probe's custom probes (contrast with fixes, target size, reflow, text zoom) do not duplicate much.
- To run everything a WCAG 2.2 AAA audit can use from axe, Probe must explicitly enable `target-size`, `color-contrast-enhanced`, `identical-links-same-purpose`, `meta-refresh-no-exceptions`, and decide on the experimental rules; a default `axe.run()` runs none of them.

### Gaps
- GitHub's release page did not show years. 4.11.0 (09 Oct) is presumed 2025 and 4.10.3 (05 Mar) presumed 2025; a search result gave "16 January 2026" for 4.11.0, which appears to be a downstream product's adoption date, not the axe-core release date. Not resolved.
- I did not verify the `enabled` flag for each of the 90 rules individually, only for `target-size` and (by release note) `label-content-name-mismatch`.
- No announcement of an axe-core 5.0 date was found; not searched in depth.

## 2. Coverage claims: Deque's "57%" versus independent findings

### Takeaway
Deque's 57 percent figure counts issue volume in Deque's own first-time audits, not the share of WCAG criteria; it is vendor-published and not independently replicated. Independent seeded-defect tests put axe and its peers far lower (about 30 percent of 142 barriers in GOV.UK's 2018 audit; 3.8 to 10.6 percent of 104 defects for six anonymised scanners in Equal Entry's 2024 study).

### Cited Findings
- Deque press release dated 10 March 2021: automated testing with axe tools identified on average 57 percent of accessibility issues, from anonymised data on over 2,000 audits, over 13,000 pages (all first-time assessments) and nearly 300,000 issues. Deque contrasts this with the common 20 to 30 percent figure, which is based on the share of WCAG success criteria that tools can test; the 57 percent is by issue count. No breakdown by issue type and no time period is given on that page. — [Deque, 10 March 2021](https://www.deque.com/blog/automated-testing-study-identifies-57-percent-of-digital-accessibility-issues/)
- The axe-core README repeats the claim as finding "on average 57% of WCAG issues automatically" and states the manifesto goal of zero false positives ("bugs notwithstanding"); elements it cannot judge are returned as incomplete. — [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)
- GOV.UK accessibility tool audit (last updated 13 April 2018): 142 deliberately introduced barriers on one page, 13 tools. aXe found 29 percent outright and 30 percent including items flagged for human review. Others: Tenon 34/34, WAVE 30/39, Siteimprove 29/36, HTML_CodeSniffer 20/34, Google ADT 17/17, SortSite 40 (highest outright), FAE 50 including warnings (highest overall). The axe version is not stated. — [alphagov accessibility-tool-audit](https://alphagov.github.io/accessibility-tool-audit/)
- Equal Entry (published 11 April 2024, tested autumn 2023): a 31-page Shopify reference site with 104 seeded issues covering 47 WCAG 2.1 AA criteria, each defect appearing once. Tools named: aXe, SiteImprove, AudioEye, Stark, Level Access, TPGi. Results are anonymised as Scanner A to F because of anti-benchmarking terms, so axe's own score cannot be identified. Detection ranged from 3.8 percent (4 issues) to 10.6 percent (11 issues). False positives ranged from 2 to 474; half the scanners produced more false positives than true defects. — [Equal Entry](https://equalentry.com/digital-accessibility-automated-testing-tools-comparison/)
- A nine-tool academic "metatesting" comparison (arXiv 2304.07591, found via search snippet only) reported colour contrast and landmark placement as axe-core strengths and that only axe-core found invisible form-control labels. — [arXiv 2304.07591](https://arxiv.org/pdf/2304.07591)
- W3C ACT implementation report for axe-core 4.14.0 (results last updated 31 October 2026): 30 approved WCAG 2 ACT rules implemented consistently, 0 partially; of proposed rules, the page summary says 5 consistent and 9 partially consistent. — [W3C ACT implementations: axe-core](https://www.w3.org/WAI/standards-guidelines/act/implementations/axe-core/)

### Inferences
- The two measures are not comparable. Volume-weighted figures are dominated by a few frequent, machine-detectable failures (contrast, missing names), while seeded-defect studies give each defect equal weight and include many defects that need judgement. A site whose problems are keyboard traps, focus order or wrong alt text can score well in axe and still be badly inaccessible.
- For an "honest" product, the defensible wording is that a clean axe result says nothing about the roughly 60 to 65 percent of A/AA criteria axe has no rule for (see section 1), and that even the vendor's own best case leaves 43 percent of issues by volume undetected.
- The GOV.UK figure is from an axe version of 2018 or earlier (roughly axe 2.x/3.0); rules have been added since, so 29 percent is a dated lower reference, not a current measurement.

### Gaps
- No independent, current (2025 to 2026) per-tool measurement of axe-core 4.x detection rate was found.
- I could not find Deque's often-quoted "about 80 percent with Intelligent Guided Tests" claim on any page I fetched; treat that figure as unverified.
- No relevant evaluation by Adrian Roselli, Karl Groves, TPGi or WebAIM was located in the searches run; this is absence of search results, not evidence they have not written on it.
- The full Deque coverage report PDF (with category breakdown) was not fetched.

## 3. Result categories and the colour-contrast algorithm

### Takeaway
axe sorts every rule into `violations`, `passes`, `incomplete` (needs review) or `inapplicable`, and its contrast check deliberately returns incomplete whenever it cannot resolve a single solid background or foreground colour. The source shows it considers `background-color`, presence of `background-image`, thin text shadows and limited blend modes, and gives up (incomplete) on images, gradients, overlap, large pseudo-elements and unparsable colours; it does not compute contrast over images or gradients at all.

### Cited Findings
- Top-level result fields: `url`, `timestamp`, `testEngine`, `testEnvironment`, `passes`, `violations`, `incomplete`, `inapplicable`. `incomplete` is the "needs review" bucket. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- A rule definition can set `reviewOnFail`, which turns failures into incomplete results; rules also have `excludeHidden` (default true) and `pageLevel`. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- "Axe does not test hidden regions": inactive menus, closed modals and similar must be opened and the page analysed again. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- The complete list of incomplete reasons for `color-contrast` (message keys): `bgImage` (background image), `bgGradient` (background gradient), `imgNode` (element contains an image node), `bgOverlap` (overlapped by another element), `complexTextShadows`, `fgAlpha` (foreground alpha transparency), `elmPartiallyObscured`, `elmPartiallyObscuring`, `outsideViewport`, `equalRatio` (1:1 ratio), `shortTextContent` (content too short to tell if it is real text), `emptyValue` (empty field, test with a value entered), `nonBmp` (only non-text characters), `pseudoContent` (pseudo-element), `colorParse` (could not parse colour string), plus a default "Unable to determine contrast ratio". `color-contrast-enhanced` has the same set apart from `complexTextShadows`. — [locales/_template.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/locales/_template.json)
- Default options for `color-contrast`: `ignoreUnicode: true`, `ignoreLength: false`, `ignorePseudo: false`, `boldValue: 700`, `boldTextPt: 14`, `largeTextPt: 18`, expected ratio 4.5 for normal and 3 for large text, `pseudoSizeThreshold: 0.25`, `shadowOutlineEmMax: 0.2`, `textStrokeEmMin: 0.03`. — [lib/checks/color/color-contrast.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/checks/color/color-contrast.json)
- Default options for `color-contrast-enhanced`: expected 7 for normal text with `minThreshold: 4.5`, expected 4.5 for large text with `minThreshold: 3`, `shadowOutlineEmMax: 0.1`. — [lib/checks/color/color-contrast-enhanced.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/checks/color/color-contrast-enhanced.json)
- Algorithm as read from the check source: (1) not visible on screen returns pass with key `hidden`; (2) emoji-only text returns incomplete `nonBmp`; (3) font size in pt is computed from computed px, bold is weight 700 or more, small versus large chosen by `boldTextPt`/`largeTextPt`; (4) `:before`/`:after` on the node or any ancestor trigger incomplete `pseudoContent` only if absolutely positioned, with a background, and covering more than 25 percent of the element area; (5) only thin text shadows are used, complex ones return incomplete; (6) background from `getBackgroundColor`, foreground from `getForegroundColor`; (7) with shadows the maximum of fg/bg, bg/shadow and shadow/fg contrast is taken; (8) a ratio outside `minThreshold`/`maxThreshold` returns pass carrying only `contrastRatio`; (9) the ratio is truncated to two decimals; (10) returns incomplete if either colour is null, if the ratio is exactly 1:1, if failing text is a single character, or if a failing field is empty. Data emitted: `fgColor`, `bgColor` (hex), `contrastRatio`, `fontSize` (as "Xpt (Ypx)"), `fontWeight`, `messageKey`, `expectedContrastRatio`, `shadowColor`, `colorParse`. — [lib/checks/color/color-contrast-evaluate.js](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/checks/color/color-contrast-evaluate.js)
- Background resolution as read from source: walks the stack of elements under the text from top to bottom; any element with an image returns null (incomplete); fully transparent layers are skipped; a non-inline element with a background that does not fully contain the text rectangles sets `elmPartiallyObscured` and returns null; an opaque layer ends the walk; semi-transparent layers are flattened bottom-up onto opaque white; html/body canvas background rules are applied; `mix-blend-mode` is read for html and body. The file does not reference `filter` or `backdrop-filter`. — [lib/commons/color/get-background-color.js](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/commons/color/get-background-color.js)
- Deque's rule help page (4.11) says background transparency and opacity are taken into account, foreground transparency and opacity are harder to detect, and that text with a `background-image`, text obscured by other elements, and images of text are not reported. It lists gradients, pseudo-element backgrounds, backgrounds made with borders, overlap from positioning and off-viewport elements as hard cases. Large text is 18pt (24 CSS px) or 14pt bold (about 19 CSS px). — [Deque University: color-contrast 4.11](https://dequeuniversity.com/rules/axe/4.11/color-contrast)
- Modern colour syntax: 4.11.1 fixed contrast for `oklch` and `oklab` using `none` (issue 4959) and an earlier change (PR 4908) matched browser behaviour for out-of-gamut `oklch` colours, which had made axe's ratio differ from the ratio users computed from the reported colours. — [axe-core 4.11.1 release notes](https://docs.deque.com/axe-release-impact/4.11.1/en/release-notes); [axe-core PR 4908 mirror](https://github.tiyicn.workers.dev/dequelabs/axe-core/issues/4908)
- 4.11.1 release notes also state the release addresses a number of false positives and that fixing an edge case where colour contrast skipped pages may cause new contrast issues to be reported. — [axe-core 4.11.1 release notes](https://docs.deque.com/axe-release-impact/4.11.1/en/release-notes)
- `color-contrast` does not work under JSDOM. — [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)
- Cypress's documentation describes colour contrast as the slowest axe-core rule and the most likely to produce false positives or incomplete results (seen in search snippet). — [Cypress axe-core configuration](https://docs.cypress.io/llm/markdown/accessibility/configuration/axe-core-configuration.md)

### Inferences
- Critical for Probe: `color-contrast-enhanced` has `minThreshold` 4.5 (3 for large text). By the source logic, text below the AA threshold returns pass from the enhanced check with only `contrastRatio` attached, so the AAA rule does not report text that already fails AA. Always run `color-contrast` and `color-contrast-enhanced` together, and never read an enhanced "pass" as "meets 7:1" without checking `data.contrastRatio`.
- A `passes` entry for contrast also includes elements that are not visible (`hidden` key). A pass is "no failure detected under the conditions at scan time", not a positive measurement.
- Text over images, gradients, video, canvas and anything affected by `filter`, `backdrop-filter` or non-root `mix-blend-mode` is either incomplete or evaluated without those effects. Probe's own pixel-sampling contrast probe (screenshot-based) covers exactly the cases axe hands back as incomplete, and axe's `incomplete[].nodes[].any[].data.messageKey` is a ready-made list of where to aim it.
- Because colours are taken from computed style, `color-mix()` should arrive already resolved by Chromium; failures would then surface as `colorParse` incomplete rather than silent passes. This is inference from the algorithm, not a tested fact.
- The source summary states validity is `contrast > expected` (strict). If accurate, a ratio of exactly 4.50 after truncation would fail although WCAG requires "at least" 4.5:1. Verify against the source line before relying on either reading.
- axe checks default state only: no hover, focus, visited, placeholder-specific handling was seen in the files read; states need separate passes driven by Playwright.

### Gaps
- I did not read `getForegroundColor`, `getBackgroundStack` or `elementHasImage`, so the exact handling of element `opacity`, when `fgAlpha` is raised, whether the element is scrolled into view, and whether gradients are detected via `background-image` computed value is not confirmed at source level.
- No authoritative statement was found on `filter`, `backdrop-filter` or per-element `mix-blend-mode`; the conclusion that they are ignored rests on their absence from one source file.
- No explicit documentation of `color-mix()` support was found.
- Open issue 4441 (skip elements behind a non-native modal backdrop) was seen only in a search snippet; its status is unverified.

## 4. target-size (2.5.8, 24px) and the absence of a 44px rule

### Takeaway
`target-size` is the only WCAG 2.2 rule, is off by default, and implements 2.5.8 as "at least 24 by 24 CSS px of unobscured area, or a 24px safe circle that does not hit a neighbour", for non-inline widgets only. It returns incomplete for non-tabbable targets, overflow content and complex overlap, and there is no 2.5.5 (44px) rule, although the minimum size is a check option.

### Cited Findings
- Rule: `enabled: false`, impact serious, matcher `widget-not-inline-matches`, passes if any of the checks `target-size` or `target-offset` passes. Help text: "All touch targets must be 24px large, or leave sufficient space". — [lib/rules/target-size.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/rules/target-size.json)
- Size check as read from source: default `minSize` 24 (overridable via `options.minSize`); targets at least 10 times the minimum in both dimensions pass immediately (key `large`); neighbours are classified as overflowing content, fully obscuring or partially obscuring; neighbours with `pointer-events: none`, non-tabbable descendants and non-overlapping elements are ignored; a fully obscured target passes with key `obscured`; a too-small target fails only if it is in the tab order, otherwise incomplete; for partial obscuring it subtracts the obscuring rectangles and takes the largest remaining rectangle, returning incomplete `tooManyRects` if that fails; overlaps between elements with the same destination are ignored; reported dimensions are rounded to one decimal. — [lib/checks/mobile/target-size-evaluate.js](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/checks/mobile/target-size-evaluate.js)
- Incomplete messages: negative-tabindex element too small ("Is this a target?"), `contentOverflow` (size could not be determined due to overflow content), `partiallyObscured`, `partiallyObscuredNonTabbable` ("Is the neighbor a target?"), `tooManyRects`. The offset check reports "Safe clickable space has a diameter of X px instead of at least Y px" using `data.closestOffset` and `data.minOffset`, with incomplete variants `nonTabbableNeighbor` and `tooManyRects`. — [locales/_template.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/locales/_template.json)
- Deque's help page describes the spacing test as a virtual 24px-diameter circle centred on the undersized target that must not intersect another target or another undersized target's circle; it lists no exceptions itself and refers to W3C's Understanding document. — [Deque University: target-size 4.11](https://dequeuniversity.com/rules/axe/4.11/target-size)
- No rule in the 4.14 list carries a `wcag255` tag. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- No ACT rule id is listed for `target-size`. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)

### Inferences
- Limits that matter: inline links in text are excluded by the matcher (consistent with the 2.5.8 inline exception, but it means no data on them at all); targets without tabindex focusability (click handlers on divs, `tabindex="-1"` items in composite widgets) can never fail, only go incomplete; the "equivalent control", "user agent control" and "essential" exceptions are not assessed; results depend on the viewport and layout at scan time, so one desktop viewport run says nothing about mobile layouts.
- A 44px approximation is possible by overriding check options through `axe.configure({ checks: [{ id: 'target-size', options: { minSize: 44 } }, { id: 'target-offset', options: { minOffset: 44 } }] })`, but 2.5.5 has no spacing exception, so the `target-offset` alternative would wrongly pass undersized targets. A custom rule using only the `target-size` check, or Probe's own probe, is the correct route for 2.5.5. The `minOffset` option name is inferred from the message template; verify in `lib/checks/mobile/target-offset.json`.
- Probe's own target probe is justified: it can cover inline targets, pointer targets that are not tabbable, multiple viewports, and 44px without the spacing escape.

### Gaps
- I did not read `widget-not-inline-matches` or `target-offset-evaluate.js`, so exact matcher exclusions (for example native controls left at default size, `area` elements) are unverified.
- No independent accuracy evaluation of axe's `target-size` rule was found.

## 5. Iframes, shadow DOM, hidden content and Content Security Policy

### Takeaway
axe tests same-origin and (if configured, with axe present in each frame) cross-origin iframes, pierces open shadow roots but not closed ones, and by design skips hidden content. Under a strict CSP the engine itself runs, but getting it into the page is the problem; Deque's own Playwright guidance is to create the context with CSP bypass, and frames that could not be tested are flagged only if `frame-tested` is enabled and inspected.

### Cited Findings
- `iframes` option defaults to true; `frameWaitTime` defaults to 60000 ms; `pingWaitTime` defaults to 500 ms before a frame is considered unresponsive. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- `axe.configure({ allowedOrigins })` controls cross-origin frame communication: default same origin, `[]` blocks all frame communication, `<unsafe_all_origins>` allows all (not recommended). Configuration is not propagated into iframes; `axe.configure` must be called in each frame. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- `frame-tested` is a best-practice rule (impact critical, tag `review-item`) with messages: pass "The iframe was tested with axe-core", fail "The iframe could not be tested with axe-core", incomplete "The iframe still has to be tested with axe-core". — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md); [locales/_template.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/locales/_template.json)
- `axe.runPartial` and `axe.finishRun`: run `runPartial` in the top window and every frame (in parallel), collect results in order parent, then child frames, then siblings, and pass the array to `finishRun`. No frame messaging is needed, so it works in frames of any origin. A frame where `runPartial` failed is represented by `null` and its nested frames are omitted. `axe.utils.getFrameContexts(context, options)` gives the `frameSelector` and `frameContext` for each child frame. `finishRun` should be called only where no third-party scripts run, for example a blank page. Results carry no element references. Deque's doc recommends this approach for browser-driver integrations as safer and more stable than `axe.run`. — [doc/run-partial.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/run-partial.md)
- Deque's Node `@axe-core/playwright` uses this approach by default; its "legacy mode" reverts to the pre-4.3 behaviour with cross-origin frame testing disabled and `frame-tested` reporting untested frames, described as a last resort. — [@axe-core/playwright README](https://raw.githubusercontent.com/dequelabs/axe-core-npm/develop/packages/playwright/README.md)
- Shadow DOM: selectors for nodes inside shadow trees are returned as arrays of selectors; context can be scoped with `fromShadowDom` and `fromFrames`; the deprecated v0 shadow DOM is unsupported. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md); [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)
- Microsoft's Accessibility Insights FAQ states axe-core supports shadow DOM in open mode but not closed mode, so automated checks cannot detect issues inside a closed shadow root (seen in search snippet). — [Accessibility Insights for Web FAQ](https://accessibilityinsights.io/docs/web/reference/faq/)
- Hidden content: rules exclude hidden elements by default (`excludeHidden: true`), and hidden regions are not tested until shown. `color-contrast` sets `excludeHidden: false` and handles visibility itself. The experimental `hidden-content` rule (review-item) exists to inform users about hidden content. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md); [lib/rules/color-contrast.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/rules/color-contrast.json); [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- CSP: axe-core 4.0 (4 August 2020) announced "full support for Content Security Policy", noting custom rules no longer rely on code stored as text. — [Deque: announcing axe-core 4.0](https://www.deque.com/blog/announcing-axe-core-4-0/)
- Deque's Playwright documentation says pages with CSP enabled may cause issues and suggests creating the browser context with `bypassCSP: true` (seen in search snippet). — [Deque docs: writing tests for Playwright](https://docs.deque.com/devtools-for-web/4/en/node-pl-write-tests)
- `@axe-core/puppeteer` likewise says CSP bypass must be set before navigating (seen in search snippet). — [@axe-core/puppeteer on npm](https://npmjs.com/package/@axe-core/puppeteer)
- By default axe preloads assets (`preload: true`, CSSOM and media, 10000 ms timeout) before rules run. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)

### Inferences
- Recommended Python design: do not use `page.add_script_tag` (a `<script>` element is subject to the page's `script-src`). Either (a) create the context with `browser.new_context(bypass_csp=True)`, or (b) inject the axe source with `frame.evaluate(axe_source)` per frame, which goes through the DevTools protocol rather than a script element. Option (a) is what Deque documents; option (b) should be tested against a strict-CSP and Trusted Types fixture before being trusted. Either way, record in the job output which method was used, since bypassing CSP changes the page's runtime conditions slightly.
- For frames, mirror Deque's Node integration: iterate `page.frames` (Playwright can evaluate in cross-origin frames), inject axe and call `axe.runPartial` in each, substitute `null` for frames that throw or time out, then call `axe.finishRun` in a blank page in a separate clean context. Record every `null` frame as "not measured". This avoids `allowedOrigins` entirely.
- Honesty hooks: always enable `frame-tested`; count closed shadow roots separately (axe cannot see them, and a page script cannot enumerate them either, although Playwright's own selector engine also cannot pierce closed roots); record elements skipped as hidden (collapsed menus, tabs, accordions, dialogs) as untested states rather than passes.
- The CSSOM preload fetches cross-origin stylesheets from inside the page; on locked-down pages (`connect-src`) or slow networks this can fail or add up to 10 s. It is used by few rules (for example `css-orientation-lock`); consider `preload: false` if those rules are off. This is inference from the option description.

### Gaps
- I found no primary statement of exactly what breaks when `axe.min.js` is injected under a strict CSP without bypass (for example whether any part needs `unsafe-eval`, or how Trusted Types `require-trusted-types-for 'script'` affects it). Needs a local test.
- Closed shadow DOM non-support is from Microsoft's FAQ and older Deque guidance via search snippets, not from current axe-core documentation.
- Behaviour with `<object>`, `<embed>`, `<frame>`/`<frameset>`, sandboxed iframes without `allow-scripts`, and PDF viewers was not researched.

## 6. Python integration options and the JSON result shape

### Takeaway
Deque ships no open-source Python/Playwright binding (`@axe-core/playwright` is Node only), and the three community packages are thin wrappers that inject `axe.min.js` and call `axe.run`. For a service that must pin versions, enable non-default rules, handle frames and CSP and record what was not measured, vendoring `axe.min.js` and calling it directly through Playwright is the most controllable option; `pytest-playwright-axe` is the best-maintained wrapper if one is wanted.

### Cited Findings
- `@axe-core/playwright` (Deque, Node): `new AxeBuilder({ page })` with `include`, `exclude`, `withTags`, `withRules`, `disableRules`, `options`, `setLegacyMode`, `analyze`. Its major and minor version track the axe-core version it bundles. — [@axe-core/playwright README](https://raw.githubusercontent.com/dequelabs/axe-core-npm/develop/packages/playwright/README.md)
- Deque's own list of its integrations covers JavaScript (react, cli, webdriverjs, webdriverio, playwright, puppeteer), Java Selenium and Ruby (capybara, cucumber, rspec, selenium, watir); no Deque Python package is listed. The community list includes "Axe Selenium Python". — [doc/projects.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/projects.md)
- Deque does document a commercial "axe DevTools Python" installed via pip, part of the paid axe DevTools for Web product (seen as a search result title only). — [Deque docs: installing axe DevTools Python](https://docs.deque.com/devtools-for-web/4/en/py-getting-started)
- `axe-playwright-python`: by Pamela Fox; latest 0.1.8 uploaded 2026-07-24; earlier 0.1.7 on 2025-12-01, 0.1.6 on 2025-10-24, 0.1.5 on 2025-06-22, 0.1.0 to 0.1.4 in July 2023; requires Python 3.8 or later; PyPI metadata has no licence field; usage is `Axe().run(page)` returning an object with `violations_count` and `response` (the full axe result). Based on `axe-core-python`. — [axe-playwright-python on PyPI](https://pypi.org/pypi/axe-playwright-python/json); [GitHub repository](https://github.com/pamelafox/axe-playwright-python)
- `pytest-playwright-axe`: by Dave Harding (GitHub `davethepunkyone`); MIT; first release 0.0.1b0 on 2025-03-26; latest 4.14.0 uploaded 2026-10-13; version numbers follow the bundled axe-core release (4.11.3, 4.11.4, 4.12.0, 4.12.1, 4.13.0, 4.14.0 all published within about a week of upstream); requires Python 3.12 or later and pytest-playwright 0.7.1 or later; API `Axe().run(page)` (returns dict, includes iframes), `run_list`, `configure`, `reset`, `get_rules`; HTML and JSON reports; strict mode; a bundled WCAG 2.2 AA options preset; claims cross-origin iframe scanning. — [pytest-playwright-axe on PyPI](https://pypi.org/pypi/pytest-playwright-axe/json)
- `axe-core-python`: by Ruslan Iskov; MIT; a single release, 0.1.0, uploaded 2022-09-01; supports Selenium 4.4 or later or Playwright 1.25 or later. — [axe-core-python on PyPI](https://pypi.org/pypi/axe-core-python/json)
- The Playwright Python documentation has no accessibility-testing page: `playwright.dev/python/docs/accessibility-testing` returned HTTP 404 on 15 November 2026. — [playwright.dev (404)](https://playwright.dev/python/docs/accessibility-testing)
- Result shape. Rule result: `id`, `description`, `help`, `helpUrl`, `impact`, `tags`, `nodes`. Node: `html`, `impact`, `target`, `any`, `all`, `none`, and `failureSummary` (violations and incomplete only). Check: `id`, `impact`, `message`, optional `data`, optional `relatedNodes` (each with `target` and `html`). `target` has one selector string per frame level; shadow DOM targets are arrays of selectors. Optional per-node additions when requested: `xpath`, `ancestry`, `element`. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- `impact` values used in the rule list are minor, moderate, serious, critical. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- Reporters available: `v1` (default), `v2`, `raw`, `raw-env`, `no-passes`, or a custom function. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)

Illustrative shape assembled from the fields documented in API.md (values are examples, not captured output):

```json
{
  "testEngine": {"name": "axe-core", "version": "4.14.0"},
  "testEnvironment": {"userAgent": "...", "windowWidth": 1280, "windowHeight": 720},
  "timestamp": "2026-11-15T10:00:00.000Z",
  "url": "https://example.com/",
  "violations": [{
    "id": "color-contrast",
    "impact": "serious",
    "tags": ["cat.color", "wcag2aa", "wcag143", "ACT", "EN-301-549", "EN-9.1.4.3"],
    "description": "Ensure the contrast between foreground and background colors meets WCAG 2 AA minimum contrast ratio thresholds",
    "help": "Elements must meet minimum color contrast ratio thresholds",
    "helpUrl": "https://dequeuniversity.com/rules/axe/4.14/color-contrast?application=axeAPI",
    "nodes": [{
      "html": "<p class=\"muted\">...</p>",
      "impact": "serious",
      "target": ["iframe#checkout", "p.muted"],
      "failureSummary": "Fix any of the following: ...",
      "any": [{
        "id": "color-contrast",
        "impact": "serious",
        "message": "Element has insufficient color contrast of 3.2 ...",
        "data": {"fgColor": "#999999", "bgColor": "#ffffff", "contrastRatio": 3.2,
                 "fontSize": "12.0pt (16px)", "fontWeight": "normal",
                 "expectedContrastRatio": "4.5:1", "messageKey": null},
        "relatedNodes": [{"html": "<body>", "target": ["body"]}]
      }],
      "all": [],
      "none": []
    }]
  }],
  "passes": [],
  "incomplete": [],
  "inapplicable": []
}
```

### Inferences
- Recommendation for Probe: vendor a pinned `axe.min.js` (from the npm tarball, with checksum), inject per frame, and call `axe.runPartial`/`axe.finishRun` (or `axe.run` for simple pages) via `page.evaluate`. Reasons: Probe needs rules that are off by default, per-check `data` (including `messageKey`) for its "could not measure" reporting, control over CSP and frame handling, and a recorded engine version per job. The wrappers add reporting and pytest ergonomics that a queue worker does not need, and each has a single maintainer.
- If a wrapper is preferred, `pytest-playwright-axe` is the only one tracking axe-core releases promptly (4.14.0 eight days after upstream). `axe-playwright-python` is alive but slow-moving and its bundled axe-core version is not stated in metadata. `axe-core-python` is effectively abandoned (one release, 2022) and will bundle an axe-core from 2022.
- `helpUrl` points at dequeuniversity.com with an `application` parameter taken from `axe.configure({ branding })` (default `axeAPI`); a hosted service may want to set its own application name or supply its own help links.
- Store the `testEngine.version` and the exact options with each job so results are reproducible when the rule set changes (Deque's own release notes say counts move between versions).

### Gaps
- The axe-core version bundled in `axe-playwright-python` 0.1.8 was not determined.
- Whether `pytest-playwright-axe` really tests cross-origin frames via `runPartial` or via `allowedOrigins` was not verified in its source.
- The example JSON's `testEnvironment` sub-fields and the exact `helpUrl` format come from my knowledge of axe output, not from a captured 4.14.0 run; capture a real result before fixing a schema.
- Licence of `axe-playwright-python` is not declared in PyPI metadata; check the repository's LICENSE file before depending on it commercially.

## 7. Configuration, custom rules, locales and performance

### Takeaway
Everything Probe needs is controllable through `axe.run(context, options)` and `axe.configure`: rule selection by tag or id, per-rule enabling, selector formats, frame handling, custom checks and rules, and locales. The main documented performance levers are `resultTypes`, turning off selector generation extras, and limiting colour contrast; Deque documents more than 10 seconds for pages above roughly 50,000 elements.

### Cited Findings
- `axe.run` options and defaults: `runOnly` (tags or rule ids), `rules` (`{ id: { enabled } }`), `reporter` (`v1`), `resultTypes`, `selectors` (true), `ancestry` (false), `xpath` (false), `absolutePaths` (false), `iframes` (true), `elementRef` (false), `frameWaitTime` (60000 ms), `preload` (true; object form with `assets` and `timeout`, default 10000 ms), `performanceTimer` (false; logs rule timings to the console), `pingWaitTime` (500 ms). — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- Context forms: element, NodeList, CSS selector or array of selectors, `{ include, exclude }`, `{ fromFrames }`, `{ fromShadowDom }`. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- `axe.configure` accepts `branding`, `reporter`, `checks` (each with `id`, `evaluate`, `after`, `options`, `enabled`), `rules` (each with `id`, `impact`, `reviewOnFail`, `selector` default `*`, `excludeHidden` default true, `enabled` default true, `pageLevel` default false, `any`, `all`, `none`, `tags`, `matches`), `standards`, `locale`, `axeVersion`, `disableOtherRules`, `noHtml`, `allowedOrigins`. `axe.reset()` restores defaults but does not unregister added rules or checks. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- Other APIs: `axe.setup`/`axe.teardown` (virtual tree for `axe.commons`), `axe.frameMessenger` (replace `postMessage` transport), `axe.runPartial`/`axe.finishRun`, `axe.cleanup`. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- Performance guidance: very large pages (over about 50K elements) can take more than 10 seconds; `resultTypes: ['violations']` reduces the work of computing unique selectors, and result types not listed return at most one node per rule; for sites with shared styles, run colour contrast on a representative sample of pages only. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- `getFrameContexts` builds a flattened tree, which is slow and can go stale; call `runPartial` straight afterwards and once per frame. — [doc/run-partial.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/run-partial.md)
- The contrast minimum has been configurable since 4.0 (example given: 4.5:1 to 5:1), rule-level impact can be overridden, and the `standards` object lets users add ARIA attributes axe does not yet know. — [Deque: announcing axe-core 4.0](https://www.deque.com/blog/announcing-axe-core-4-0/)
- Lighthouse's configuration is a real-world performance profile: `resultTypes` limited to violations and inapplicable, `elementRef: true`, `noHtml: true`. — [Lighthouse accessibility gatherer](https://github.com/GoogleChrome/lighthouse/blob/main/core/gather/gatherers/accessibility.js)
- Supported browsers: Edge 40+, Chrome 42+, Firefox 38+, Safari 7+; only Chrome and Firefox are tested on every pull request. — [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)

### Inferences
- `resultTypes` conflicts with honesty: restricting to violations truncates `incomplete` to one node per rule. Probe should request at least `['violations', 'incomplete']` and treat `passes` and `inapplicable` as rule-level signals only.
- Suggested Probe options: `runOnly` omitted, with an explicit `rules` map enabling `target-size`, `color-contrast-enhanced`, `identical-links-same-purpose`, `meta-refresh-no-exceptions`, `frame-tested` and chosen experimental rules; `ancestry: true` or `xpath: true` for stable node identity across probes; `elementRef` unusable across the Playwright boundary (and absent from `runPartial` results anyway).
- `incomplete` nodes for `color-contrast` double as a work list for Probe's own pixel-based contrast probe; similarly `target-size` incompletes list candidates for its target probe. Using axe as a discovery pass and Probe's probes as the measuring pass avoids double reporting.
- Wrap the axe call in Probe's own timeout shorter than `frameWaitTime` (60 s default) and report a timeout as "axe did not complete", never as zero findings.

### Gaps
- No published memory figures for axe-core on large pages were found, and no current benchmark of run time by rule. The only quantitative statement is Deque's "over 50K elements, over 10 seconds".
- Custom-rule authoring details (doc/developer-guide.md, doc/rule-development.md) and the plugin API were not read.
- Whether `axe.configure` of custom checks with function bodies works under strict CSP when passed through `page.evaluate` was not tested.

## 8. Licence (MPL 2.0), trademark limits and Deque's paid products

### Takeaway
MPL 2.0 lets a commercial hosted service use unmodified axe-core server-side with no obligations, and imposes only file-level duties (notice, and where to get source) if Probe distributes the file, for example in a public repository or container image; modified axe files must stay MPL if distributed. Separately, Deque's trademark policy allows plain-text truthful statements such as "uses axe-core" with an attribution line, but forbids putting "axe" in a product name, using logos without permission, and distributing modified versions under the name.

### Cited Findings
- axe-core is distributed under MPL 2.0 and bundles third-party dependencies under their own licences, listed in `LICENSE-3RD-PARTY.txt`. — [axe-core README](https://raw.githubusercontent.com/dequelabs/axe-core/develop/README.md)
- MPL FAQ Q5 and Q6: merely using MPL software, and distributing or modifying it inside an organisation, carries no requirements. — [Mozilla MPL 2.0 FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)
- MPL FAQ Q17: code that runs on a server is not distributed to the user; code sent to the client (HTML, CSS, JavaScript) is distributed. — [Mozilla MPL 2.0 FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)
- MPL FAQ Q7 to Q9 and Q22: when distributing outside the organisation, recipients must be told how to obtain the source and that it is under the MPL; licence notices must not be removed or altered. — [Mozilla MPL 2.0 FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)
- MPL FAQ Q16: minified JavaScript is Executable form; the boilerplate need not be preserved in it, but recipients must be told where the source is, for example by a comment or link. — [Mozilla MPL 2.0 FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)
- MPL FAQ Q1 and Q11: copyleft is per file; modifications to MPL files must be MPL-licensed and made available to recipients; new files containing no MPL code are not modifications and can be under any licence, including when combined into a larger proprietary work. — [Mozilla MPL 2.0 FAQ](https://www.mozilla.org/en-US/MPL/2.0/FAQ/)
- Deque trademark policy: covered marks are DEQUE, DEQUELABS, AXE (registered) and AXE-CORE (registered). Permitted without permission: plain-text use to truthfully refer or link to Deque's software, and truthful statements that software is based on or compatible with it. Any use must carry the notice "[Deque trademark] is a trademark of Deque Systems, Inc. in the US and other countries." Logos and any other use need prior written permission. Prohibited: implying endorsement or affiliation, using the marks for non-Deque products, and "You may not distribute any modified software under the Deque Trademarks." For related community software: "The name of such software may not include, in whole or in part, the Deque Trademarks." Deque may withdraw consent at its discretion. — [Deque Trademarks](https://www.deque.com/legal/trademarks/)
- Deque's products as described on its own site index: axe-core is the open-source rules engine Deque created and owns; axe DevTools covers browser, IDE and CI/CD testing for web plus native mobile testing and code linting; axe Monitor is sitewide scanning and reporting; axe Auditor is guided manual audits; Intelligent Guided Tests are semi-automated tests; axe Assistant is an AI chatbot; axe MCP Server brings remediation guidance into the IDE. Subscriptions are tiered free, pro and enterprise. — [deque.com/llms.txt](https://www.deque.com/llms.txt)
- Deque's Developer Hub release notes of 29 October 2026 added axe-core 4.14.0 to its supported versions (seen in search snippet), showing the paid products track the open engine closely. — [Deque Developer Hub release notes 2026](https://docs.deque.com/developer-hub/2/en/dh-rn-2026)

### Inferences
- Unmodified file, injected into Probe's own headless Chromium on Probe's servers: the copy never leaves Probe's infrastructure, so under Q17 this is use, not distribution, and MPL imposes nothing. The scanned site's owner and Probe's customers receive results, not the file.
- If Probe is open source or ships a Docker image, wheel or repository that contains `axe.min.js`, that is distribution: keep the file's licence header, include or link the MPL 2.0 text and `LICENSE-3RD-PARTY.txt`, and state where the corresponding source is (the tagged axe-core release). Probe's own code can be under any licence, open or proprietary.
- If Probe modifies axe-core files: for purely server-side use there is still no distribution; if the modified file is distributed, the modified source must be published under MPL 2.0, and under the trademark policy it must not be presented as "axe-core". Custom rules and checks registered through `axe.configure` live in Probe's own files and are not modifications of MPL files.
- Marketing: "Probe runs the open-source axe-core engine" in plain text with the attribution sentence is within the stated policy. Names such as "ProbeAxe" or an "axe score", the axe logo, or wording implying Deque endorsement are not. Note that `pytest-playwright-axe` writes "axe-core®" with the registered symbol throughout its description, a pattern Probe could follow.
- axe results link to dequeuniversity.com help pages; linking is allowed by the policy, but reproducing Deque University text inside Probe's reports is a copyright question separate from MPL (the help metadata strings inside axe-core itself are MPL-covered).
- This is a reading of public licence FAQs, not legal advice; a short review by counsel is sensible before launch.

### Gaps
- I did not read the MPL 2.0 licence text itself (sections 2.3 trademark exclusion, 2.1(b) patent grant, 5.2 patent termination); the FAQ does not cover them.
- Current pricing and exact feature split between free and paid axe DevTools tiers, axe Linter and axe DevTools Mobile were not verified on Deque pages; third-party comparison sites gave conflicting numbers and are not cited.
- Deque's "Axe Products Terms of Use" (October 2025 PDF) governs the paid products and Deque-hosted services, and may contain anti-benchmarking or usage terms; it was not read. It should not apply to the MPL-licensed npm package, but that is unverified.
- Licence terms for Deque University rule help content were not checked.

## 9. Who builds on axe-core, and what Lighthouse leaves out

### Takeaway
axe-core is the de facto shared engine: Deque's document lists 17 Deque and 38 community projects, including Google Lighthouse, Microsoft Accessibility Insights, Storybook's a11y addon, cypress-axe and jest-axe. Lighthouse runs a reduced configuration (WCAG A/AA tags plus a hand-picked list, with 16 rules explicitly disabled), so a Lighthouse accessibility score is a subset of an axe run.

### Cited Findings
- Community projects listed include Lighthouse, Webhint, Accessibility Insights for Web, Ace by DAISY, Axe Selenium Python, ember-a11y-testing, storybook-addon-a11y, Cypress-axe, Jest-axe, axe-TestCafe, vue-axe, Selenium.Axe for .NET, axe-sarif-converter, Rocket Validator, Sitebulb, A11y Audit Elixir, Accented and Happo; 38 community and 17 Deque entries in total. — [doc/projects.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/projects.md)
- Lighthouse's gatherer runs axe with `runOnly` tags `wcag2a` and `wcag2aa`, `resultTypes` violations and inapplicable, `elementRef: true`, and `noHtml: true`. — [Lighthouse accessibility gatherer](https://github.com/GoogleChrome/lighthouse/blob/main/core/gather/gatherers/accessibility.js)
- Lighthouse explicitly enables: accesskeys, aria-allowed-role, aria-conditional-attr, aria-deprecated-role, aria-dialog-name, aria-prohibited-attr, aria-treeitem-name, aria-text, autocomplete-valid, empty-heading, heading-order, html-xml-lang-mismatch, identical-links-same-purpose, image-redundant-alt, input-button-name, label-content-name-mismatch, landmark-one-main, link-in-text-block, meta-viewport, presentation-role-conflict, select-name, skip-link, svg-img-alt, tabindex, table-duplicate-name, table-fake-caption, target-size, td-has-header. — [Lighthouse accessibility gatherer](https://github.com/GoogleChrome/lighthouse/blob/main/core/gather/gatherers/accessibility.js)
- Lighthouse explicitly disables: area-alt, aria-braille-equivalent, aria-roledescription, audio-caption, blink, duplicate-id, frame-focusable-content, frame-title-unique, marquee, no-autoplay-audio, role-img-alt, scrollable-region-focusable, server-side-image-map, nested-interactive (comment cites axe-core issue 2958), summary-name (comment cites Lighthouse issue 16163), aria-tab-name (TODO to add later). — [Lighthouse accessibility gatherer](https://github.com/GoogleChrome/lighthouse/blob/main/core/gather/gatherers/accessibility.js)
- Deque reports axe-core passing 5 billion downloads (blog title seen in search results only). — [Deque: axe-core at 5 billion](https://www.deque.com/?p=61833)

### Inferences
- Lighthouse omits `color-contrast-enhanced` and `meta-refresh-no-exceptions` (AAA), most best-practice landmark rules (`region`, landmark-*, `page-has-heading-one`), and the rules listed above; it does include `target-size` and `identical-links-same-purpose`. Probe running the full rule set therefore reports strictly more axe rules than Lighthouse, which is a factual differentiator.
- Because so many tools share one engine, "we also passed Lighthouse/axe DevTools/Accessibility Insights" is not independent confirmation; they share the same blind spots. Probe's custom probes are where independent signal comes from.
- Lighthouse's choice to disable `nested-interactive`, `scrollable-region-focusable` and `summary-name` suggests Google judged them too noisy or slow; Probe might report them at lower confidence.

### Gaps
- Pa11y's axe runner is not in Deque's list and was not verified (Pa11y supports `htmlcs` and `axe` runners to my knowledge; unsourced here).
- Which axe-core versions the current Lighthouse and Accessibility Insights releases bundle was not checked.
- The Lighthouse file was read from `main` on 15 November 2026 via a summarising fetch; the list should be re-read before publication.

## 10. Known false positives, false negatives and scan-timing problems for a hosted scanner

### Takeaway
axe evaluates one DOM and style snapshot, so its results depend on when and in what state the page is scanned: mid-transition colours, unopened widgets, lazy or virtualised content, overlays and viewport size all change the output. Documented problem areas are colour contrast (timing, opacity, overlap) and hidden or not-yet-rendered content, and Deque's own release notes confirm that counts shift between versions.

### Cited Findings
- Hidden regions (inactive menus, modal windows) are not tested until rendered and re-analysed. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- Running axe before CSS colour transitions finished produced contrast failures that only appeared in dark mode in the pydata-sphinx-theme project (issue 1427, via search snippet); a Storybook-testing report describes the same pattern, worked around with `prefers-reduced-motion`. — [pydata-sphinx-theme issue 1427 mirror](https://gb.xjqchip.workers.dev/pydata/pydata-sphinx-theme/issues/1427); [axe-storybook-testing issue 39](https://github-redirect.dependabot.com/chanzuckerberg/axe-storybook-testing/issues/39)
- A reported regression: after axe began applying opacity in contrast calculation, clipped or visually hidden elements were flagged as contrast violations (via search snippet of an issue mirror). — [issue mirror: false colour contrast violations with clip or opacity](https://lightrun.com/answers/dequelabs-axe-core-false-color-contrast-violations-on-elements-with-the-clip-or-opacity-styles)
- 4.11.1 fixed several false positives, fixed `oklch`/`oklab` handling, stopped returning incomplete on textarea, and fixed a case where colour contrast skipped pages, which may raise reported counts. 4.13.0 and 4.14.0 again fixed false positives in aria-allowed-role, aria-prohibited-attr and color-contrast. — [axe-core 4.11.1 release notes](https://docs.deque.com/axe-release-impact/4.11.1/en/release-notes); [axe-core releases](https://github.com/dequelabs/axe-core/releases)
- Contrast is incomplete when the element is overlapped (`bgOverlap`), partially obscured or obscuring, or outside the viewport (`outsideViewport`). — [locales/_template.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/locales/_template.json)
- Equal Entry found scanners varied from 2 to 474 false positives on the same site, and that template repetition inflates raw counts. Results were anonymised, so this is about the tool class, not axe specifically. — [Equal Entry](https://equalentry.com/digital-accessibility-automated-testing-tools-comparison/)
- Deque maintains a per-release "axe release impact" documentation set, showing that result changes between versions are expected and tracked. — [axe-core 4.11.1 release notes](https://docs.deque.com/axe-release-impact/4.11.1/en/release-notes)

### Inferences
- Before `axe.run`, Probe should: wait for network and DOM quiet; emulate `prefers-reduced-motion: reduce` and/or wait for running animations and transitions to finish (`document.getAnimations()`); scroll the full page to trigger lazy loading, then return to top; and record these steps in the job.
- Cookie and consent banners and other overlays cause `bgOverlap`/`elmPartiallyObscured` incompletes and hide content behind them. Scan once as loaded and report the overlay as a limiting condition; do not auto-accept consent on a user's behalf without an explicit product decision.
- Virtualised lists, infinite scroll, closed dialogs, collapsed accordions, inactive tabs and unopened menus exist only partially in the DOM; axe reports on what is present. State this as "tested the initial state only" and count hidden interactive regions where detectable.
- Single-page apps: a URL is not a state. Routes reached only by client-side navigation are not scanned unless Probe drives them; `document-title` and landmark rules reflect only the current view.
- Viewport dependence: `target-size`, `meta-viewport`, reflow-related layout and contrast overlap all vary by viewport; a single 1280px run under-reports mobile failures.
- Duplicated template defects inflate counts; group by rule plus normalised selector or ancestry across pages for reporting.
- Bot protection, geo-blocking, login walls and error pages produce "clean" scans of the wrong document. Check HTTP status, final URL and a minimum-content heuristic before trusting any result.
- Typical false-negative areas implied by sections 1 and 3: meaningfulness of alt text and names, keyboard operability and focus order, focus visibility, contrast over images and gradients, non-text contrast, reflow, text spacing set outside inline styles, error handling, and everything time- or media-based beyond the presence of a captions track.

### Gaps
- I did not find primary axe-core issues specifically about virtualised lists, cookie banners or SPA route changes; those points are reasoned from the documented snapshot model.
- Several issue references came through third-party mirrors of GitHub issues and were not confirmed on github.com.
- No quantified false-positive rate for axe-core 4.x from an independent source was found.

## 11. Mapping rule ids to WCAG success criteria: machine-readable sources

### Takeaway
The mapping is machine-readable inside axe-core itself: each rule's `tags` array carries `wcag###` tags for the criteria and a level tag, and rules carry `actIds` linking to W3C ACT rules. Probe can generate its mapping table at runtime from the injected engine and should store it per engine version.

### Cited Findings
- Criterion tags take the form `wcag` plus digits, for example `wcag111` for SC 1.1.1; level tags are `wcag2a`, `wcag2aa`, `wcag2aaa`, `wcag21a`, `wcag21aa`, `wcag22aa`. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)
- Rule definitions are JSON with `id`, `impact`, `tags`, `actIds`, `metadata.description`, `metadata.help`, and the `any`/`all`/`none` check lists; for example `color-contrast` has `actIds: ["afw4f7", "09o5cg"]`. — [lib/rules/color-contrast.json](https://raw.githubusercontent.com/dequelabs/axe-core/develop/lib/rules/color-contrast.json)
- `doc/rule-descriptions.md` tabulates every rule with impact, tags and ACT rule ids. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- Rules can map to several criteria: `link-name` and `area-alt` to 2.4.4 and 4.1.2; `input-image-alt` to 1.1.1 and 4.1.2; `aria-hidden-body` to 1.3.1 and 4.1.2; `scrollable-region-focusable` to 2.1.1 and 2.1.3; `meta-refresh-no-exceptions` to 2.2.4 and 3.2.5. — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- Other standards are tagged the same way: Section 508 (`section508.22.a`), Trusted Tester v5 (`TT6.a`), EN 301 549 (`EN-9.1.4.3`, and `EN-301-549v4` on target-size), and RGAA v4 (`RGAA-3.2.1`). — [doc/rule-descriptions.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/rule-descriptions.md)
- W3C publishes the ACT rule to axe rule mapping for 4.14.0, for example 97a4e1 to `button-name` and `aria-command-name`; e086e5 to `label`, `aria-input-field-name`, `select-name`; afw4f7 to `color-contrast`; 09o5cg to `color-contrast-enhanced` and `color-contrast`; bisz58 to `meta-refresh-no-exceptions` and `meta-refresh`; b33eff to `css-orientation-lock`; 0ssw9k to `scrollable-region-focusable`. — [W3C ACT implementations: axe-core](https://www.w3.org/WAI/standards-guidelines/act/implementations/axe-core/)
- The Python wrapper `pytest-playwright-axe` exposes `get_rules(page, rules)` returning rules for given tags, which implies the engine's rule metadata is retrievable at runtime. — [pytest-playwright-axe on PyPI](https://pypi.org/pypi/pytest-playwright-axe/json)
- Every result object repeats the rule's `tags`, so the mapping also travels with each finding. — [doc/API.md](https://raw.githubusercontent.com/dequelabs/axe-core/develop/doc/API.md)

### Inferences
- Parsing rule: a tag matching `^wcag(\d)(\d)(\d+)$` maps to `principle.guideline.criterion` (so `wcag1412` is 1.4.12, `wcag258` is 2.5.8); the digit split is unambiguous because principle and guideline numbers are single digits. Level tags and `wcag2a-obsolete` must be excluded by pattern, since `wcag2a`, `wcag21aa`, `wcag22aa` do not match three numeric groups.
- The level tag names the WCAG version that introduced the criterion at that level, not cumulative conformance: a WCAG 2.2 AA run needs tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`, and AAA adds `wcag2aaa`. There are no `wcag21aaa`, `wcag22a` or `wcag22aaa` tags in the 4.14 rule list.
- `axe.getRules()` in the injected page returns rule id, description, help, helpUrl, tags and ACT ids to my knowledge of the API; I did not confirm the exact return fields in this research, so verify with one call and then persist the output per engine version as Probe's mapping table.
- Best-practice rules have no criterion tag; Probe must report them as advisory, not as WCAG failures. `heading-order` is in this group, which matters because Probe plans its own heading-order probe: neither axe nor WCAG treats skipped heading levels as a definite failure.
- A rule mapping to a criterion means "this failure pattern is evidence against the criterion", not "criterion tested"; passing all rules tagged `wcag131` does not establish conformance with 1.3.1.

### Gaps
- The W3C ACT page was only read for its first 100,000 characters; mappings for the later proposed rules were truncated, and the page's own summary (5 consistent, 9 partial among proposed rules) did not match its per-rule labels as extracted (6 and 8).
- I did not confirm the documented return shape of `axe.getRules()` from API.md in this session.
- No single published JSON file of "rule id to SC" outside the package was identified; the package's rule metadata is the source of truth.
