# Coding standards: the website (`web/`)

The workflow for every change (plan, check, verify, PR, merge) and the definition of done are in
[`../ENGINEERING.md`](../ENGINEERING.md); this file is the website's detail under it.

The rules every change to the website follows, what checks each one, and the agent skills that
review code against them. Where a rule can be checked by a machine, it is, on every commit, on
every push and in CI. The rest is checked in review with the skills below.

## Where each rule is checked

| Check | Command | Before a commit | Before a push | CI (`web.yml`) |
|---|---|---|---|---|
| Prettier: one format, 120 columns (`.prettierrc.json`) | `npm run format:check` (`npm run format` fixes) | formats staged files | yes | yes |
| ESLint: Next.js, TypeScript, jsx-a11y strict, no warnings | `npm run lint` | staged files | yes | yes |
| Stylelint: design tokens only | `npm run lint:css` | staged files | yes | yes |
| No checks switched off in the code | `npm run check:suppressions` | | yes | yes |
| Type check (strict TypeScript) | `npm run typecheck` | | yes | yes |
| Unit tests (Vitest) | `npm test` | | yes | yes |
| Shipped dependencies: no known high vulnerability | `npm audit --omit=dev --audit-level=high` | | | yes |
| Both builds | `npm run build`, `npm run build:scan` | | | yes |
| Browser tests (Playwright) | `npm run test:e2e` | | | yes |
| WCAG Checker scans its own site at AAA | `.github/scripts/self-audit.sh` | | | yes |

`npm run check` runs everything in the "before a push" column. The git hooks are in
`web/.husky/` and are installed by `npm ci` or `npm install` (the `prepare` script). A hook that
fails stops the commit or push: fix the problem, don't skip the hook.

## HTML: semantics first

- Use the element that means the thing: `<button>` for actions, `<a href>` for going somewhere,
  `<nav>`, `<main>`, `<section>` with a heading, `<ul>`/`<ol>` for lists, `<table>` with
  `<caption>` and `scope` for tables, `<details>`/`<summary>` for disclosures, `<dialog>` for
  dialogs. A `<div>` or `<span>` is for layout only: never clickable, never focusable unless
  it is a named scrolling region (`role="region"`, `aria-label`, `tabIndex={0}`).
- One `<h1>` per page, headings in order with no level skipped.
- ARIA only where HTML has no element for it, and never a role an element already has.
- Every control has a visible label tied to it (`<label for>` or wrapping), errors are tied
  with `aria-describedby` and marked `aria-invalid`.

Checked by ESLint's jsx-a11y strict rules (clickable `div`, missing labels, ARIA misuse,
focusable non-controls) and by the browser tests' structure checks.

## Accessibility: WCAG 2.2 AAA is the bar

- Text at least 7:1 on its background, boundaries and marks at least 3:1 (the ratios are
  written beside each colour in `tokens.css`).
- Controls at least 44 by 44 CSS pixels (`--target`).
- A visible focus ring on everything focusable (3px with a 2px gap), never hidden by a sticky
  bar.
- Everything works with the keyboard alone; focus goes somewhere sensible when the thing that
  had it disappears.
- Motion stops under `prefers-reduced-motion`; forced-colours (Windows high contrast) mode keeps
  every boundary, state, fill, key and icon visible. It paints backgrounds in the ground's colour,
  so one that carries meaning (a bar's fill, a key, an icon drawn in CSS) is drawn in system
  colours (`CanvasText`, `Canvas`, `ButtonText`) with `forced-color-adjust: none`, and kinds told
  apart by colour are told apart by shape there (solid, striped, empty).
- A link to a place on a page (`#…`, `/#…`) is a plain `<a>` (`SiteLink` and `ButtonLink` do it),
  so the browser moves focus there; `next/link` would only scroll. ESLint refuses `next/link`
  anywhere but `SiteLink`.
- To make a part rise into place as its page opens, and lift in as it first scrolls into view,
  mark it `data-lift` (the layout's `<LiftIn />` does the rest, on every page). Mark a page's
  blocks (a heading group, a section, a card), not the rows of a long list. Never hide content
  any other way: what is printed, focused or linked to is shown and in its place. Timing is the
  `--lift-*` and `--fold-*` tokens.
- Works at 320px wide with no sideways scrolling, at 400% zoom of a 1280px window, and with text at
  200% on a small phone: nothing runs off the edge or is cut off in its box (`tests/fit.ts`).

Checked by ESLint (jsx-a11y), the browser tests (target sizes, focus, reflow, keyboard), and
WCAG Checker's own scan of the built site at AAA in CI. An automated scan can't show a page is
accessible: anything new also gets a keyboard run-through and a screen reader check by a person.

## CSS: tokens only

- `src/app/tokens.css` is the one place a colour, font size, weight or family, line height,
  letter spacing, radius, border width, space, layer (`z-index`) or motion timing (a transition's
  or animation's duration, delay or easing) is written as a raw value.
  `globals.css` uses them through `var(--…)`.
- Before adding a token, use the nearest one that exists. A new token is for a new kind of
  thing, not for a value one pixel away from an existing one.
- Spacing (margin, padding, gap) uses `--space-1` to `--space-9`. Three exceptions: padding or
  gap under 1em inside a badge or inline code (it scales with its text, which a token can't),
  a 1px nudge that lines up neighbouring borders, and a printed page's margin in mm.
- Every other length too: a width, a height, an icon's size, a grid's column. Only a hairline (1px),
  a length relative to its own text (em), its box (%, fr) or the window (vh, vw) is written as it
  is. A line of reading is `--measure` wide, so under 80 characters (1.4.8).
- Five breakpoints: 30rem, 48rem, 56rem, 64rem and 80rem, written as ranges, `(width < 48rem)`
  below and `(width >= 48rem)` from it up, so no width matches both.

Checked by Stylelint (`stylelint.config.mjs`): any raw colour outside `tokens.css` (hex, a name,
`rgb()`, `hsl()` and the rest) fails, and so does any raw value for the properties above, in a
shorthand or not, and any other breakpoint or `min-width`/`max-width` media query. ESLint
refuses a hex colour written in markup (an SVG's `fill="#…"`): draw it from CSS or `currentColor`.

## Components: reuse before writing

- Before writing markup, look for the component that already draws it (`src/components/`), and
  for the helper that already computes it (`src/lib/`; the `reuse-first` skill says where to
  look).
- One component per idea. If the same markup appears a second time, make it a component.
- No inline `style={{…}}` except for values only known at run time (a bar's width, a marker's
  position).
- No boolean props that switch a component between two different layouts: make two components
  that share their parts, or give it an explicit variant (the `vercel-composition-patterns`
  skill). Components keep the native element (`<button>`, `<a>`, `<select>`, `<label for>`) and
  pass `aria-*` and other props on to it.

The small primitives are in `src/components/ui/`:

| Component | For |
|---|---|
| `Button` | An action: a `<button>`, `variant` default, primary or on-deep (outlined, on an indigo band), `size` small, default or large |
| `ButtonLink` | Going somewhere, drawn as a button: a `SiteLink` |
| `SiteLink` | A link: `next/link` for a page of this site, a plain `<a>` for a place on a page (`#…`, `/#…`) or another site, so following it moves focus to the place |
| `Card` | A white card, as the element that means it (`as` section, div, aside, article, ol, ul, li) |
| `Pause` | A breath between two pieces of text drawn apart, for screen readers, which would run them together |
| `Tag` | A few words in a small shape: `tone` accent, quiet or outline, `size` small or large (not "badge": the wording check refuses the word) |
| `StateTag`, `LevelTag` | Which list a finding is in ("Failed", "Needs a human"); a WCAG level in a box, with "Level" for screen readers |
| `Bar` | One count as a fill against the largest |
| `FilterChoice`, `LevelFilter` | A filter as a row of buttons, one pressed; the WCAG level filter |
| `FilterSelect`, `ClearFilters` | A labelled filter whose first option is no filter; "Clear the filters", always in the row, switched off with `aria-disabled` when there is nothing to clear |
| `Unavailable` | Something that can't be shown or done, said plainly, with what to do instead |
| `PageHeader` | A page's heading with an optional kicker, facts and actions |

And beside them in `src/components/`, the report's own pieces:

| Component | For |
|---|---|
| `Accordion` | A list whose items open in place, each a button in a heading: the questions, the findings, the coverage's principles |
| `NumberedList` | Steps, numbered large |
| `CoverageTiles` | The WCAG 2.2 criteria as a tile each, by how far a scan checks them (the landing page) |
| `ScanBand`, `ScanCount` | The deep band a scan's page is in; its count of steps or pages done |
| `EvidenceList`, `EvidenceItem`, `EvidenceNote` | A check's elements in a list: tab stops, elements past the edge, landmarks |
| `FindingLinks`, `CountLinks` | Links to findings with their state tags; a check's counts as links to its lists |
| `ScreenshotMap` | A whole screenshot with elements outlined (and numbered), `size` fit or actual |
| `SwatchPair`, `Swatch` | The now and fix "Aa" tiles with an arrow; one colour sample |
| `FixSamples` | A contrast fix's text before and after |
| `ReportHeader`, `CompactReportHeader` | A report's header band; the one-line one under an example's introduction (they share the buttons, `ReportActions`) |
| `ScanProblemAlert` | Why a scan didn't start, under a scan button, with Cloudflare's bot check slot |
| `Crop`, `CopyButton`, `CopyLinkButton` | A finding's crop of the screenshot; copying text (`size` as `Button`'s) or the page's link |
| `AgentPrompt` | The report as a Markdown prompt for a coding agent, to download or copy (`lib/agent-prompt.ts`) |

Checked by ESLint (`eslint.config.mjs`, `no-restricted-syntax`): a className that writes
`button`, `button-primary`, `button-small`, `button-large`, `card`, `tag` or `tag-…` (or the
old `pill`, `state-tag`, `level-box`, `rule-tile`), in a string or a template, fails anywhere
but the component that owns it (`ui/Button.tsx`, `ui/Card.tsx`, `ui/Tag.tsx`). The rest is
checked in review (the `code-review-and-quality` and `vercel-composition-patterns` skills).

## TypeScript and React

- Strict TypeScript (`strict`, `noUncheckedIndexedAccess`), no `any`; a non-null `!` needs a
  reason the type system can't see.
- Client components (`"use client"`) only where the browser is needed.
- Derive values during render instead of copying them into state with an effect.
- Keys come from the data, not the array index.

Checked by the type check and ESLint (`eslint-config-next`, typescript-eslint, React hooks).

## No switching checks off

No `eslint-disable`, `stylelint-disable`, `@ts-ignore`, `@ts-expect-error`, `@ts-nocheck` or
`.only(` in the code. A rule that is wrong for the whole site is changed once, in
`eslint.config.mjs` or `stylelint.config.mjs`, with the reason beside it, where a reviewer sees
it. Checked by `npm run check:suppressions`.

## Tests

- A change in behaviour comes with a test that fails without the change (run it before the fix,
  see it fail for the right reason, then fix).
- Browser tests check what a person sees and does: roles and names, not CSS classes.

## The agent skills

The skills are in `.claude/skills/`, pinned in `skills-lock.json`. Restore them with
`npx skills experimental_install`. Run a skill by asking Claude Code for it by name (for
example "review the UI with web-design-guidelines").

| Skill | Source | Use it for |
|---|---|---|
| `find-skills` | vercel-labs/skills | Finding more skills |
| `web-design-guidelines` | vercel-labs/agent-skills | UI and UX review against Vercel's Web Interface Guidelines |
| `vercel-react-best-practices` | vercel-labs/agent-skills | React and Next.js performance and correctness |
| `vercel-composition-patterns` | vercel-labs/agent-skills | Component design: composition, no boolean-prop layouts |
| `frontend-ui-engineering` | addyosmani/agent-skills | Building UI that works with any input, at any width |
| `accessibility-engineering` | addyosmani/agent-skills | WCAG 2.2 audits with axe-core and pa11y |
| `code-review-and-quality` | addyosmani/agent-skills | Reviewing a change before merging |
| `ci-cd-and-automation` | addyosmani/agent-skills | The quality gates in CI |
| `constraint-driven-development` | addyosmani/agent-skills | Keeping these standards from being lowered |
| `web-quality-audit`, `best-practices` | addyosmani/web-quality-skills | Whole-site audits: performance, SEO, security |
| `setup-pre-commit` | mattpocock/skills | The git hooks |
| `project-structure`, `reuse-first` | this repo | Where files go; which helper already exists |
| `verify-web-change` | this repo | Proving a website change works: builds, specs, keyboard, accessibility tree, Probe's own scan |

Skills run with the same permissions as the agent, so read a new skill before using it.

## Next steps

Found by the review of 28 November 2026 and not yet done:

1. **Dead code.** knip, for exports used only in their own file or in tests. The values `src/lib`
   exports are checked by `tests/unit/exports.test.ts`; its types and the components aren't yet.
