# Coding standards: the website (`web/`)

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
  every boundary and state visible.
- Works at 320px wide with no sideways scrolling.

Checked by ESLint (jsx-a11y), the browser tests (target sizes, focus, reflow, keyboard), and
WCAG Checker's own scan of the built site at AAA in CI. An automated scan can't show a page is
accessible: anything new also gets a keyboard run-through and a screen reader check by a person.

## CSS: tokens only

- `src/app/tokens.css` is the one place a colour, font size, weight or family, line height,
  letter spacing, radius, border width, space or layer (`z-index`) is written as a raw value.
  `globals.css` uses them through `var(--…)`.
- Before adding a token, use the nearest one that exists. A new token is for a new kind of
  thing, not for a value one pixel away from an existing one.
- Spacing (margin, padding, gap) uses `--space-1` to `--space-9`. Three exceptions: padding or
  gap under 1em inside a badge or inline code (it scales with its text, which a token can't),
  a 1px nudge that lines up neighbouring borders, and a printed page's margin in mm.
- Five breakpoints: 30rem, 48rem, 56rem, 64rem and 80rem, written as ranges, `(width < 48rem)`
  below and `(width >= 48rem)` from it up, so no width matches both.

Checked by Stylelint (`stylelint.config.mjs`): any raw colour outside `tokens.css` (hex, a name,
`rgb()`, `hsl()` and the rest) fails, and so does any raw value for the properties above, in a
shorthand or not, and any other breakpoint or `min-width`/`max-width` media query.

## Components: reuse before writing

- Before writing markup, look for the component that already draws it (`src/components/`), and
  for the helper that already computes it (`src/lib/`; the `reuse-first` skill says where to
  look).
- The shared pieces are in `src/components/Ui.tsx` (`Card`, `Pill`, `PageHeader`) and
  `CopyButton`, `Swatch`, `Crop`, `FixCard`. Use them instead of writing their classes by hand.
- One component per idea. If the same markup appears a second time, make it a component.
- No inline `style={{…}}` except for values only known at run time (a bar's width, a marker's
  position).
- No boolean props that switch a component between two different layouts: make two components
  that share their parts (the `vercel-composition-patterns` skill).

Checked in review (the `code-review-and-quality` and `vercel-composition-patterns` skills).
The component library work in "Next steps" turns more of this into lint rules.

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

Skills run with the same permissions as the agent, so read a new skill before using it.

## Next steps

Found by the review of 28 November 2026 and not yet done:

1. **Component library.** Buttons are written by hand 29 times with no `Button` component;
   `Card` is bypassed 13 times; the state tag, the evidence list, the screenshot with markers,
   the filter select and the colour-sample pair are each built 3 or 4 times. Make each one a
   component, then add an ESLint rule that refuses the hand-written classes outside it.
2. **Duplicate CSS.** 8 groups of identical rule blocks (the large page headings, the 44px
   link targets, the small capital labels).
3. **Dead code.** knip, for about 40 exports used only in their own file or in tests.
