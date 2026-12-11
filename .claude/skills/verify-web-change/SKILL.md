---
name: verify-web-change
description: How to prove a change to Probe's website (web/) works before calling it done — the checks, both builds, Playwright with CI=1, a real keyboard sweep, the accessibility tree, 320px and 200% zoom, reduced motion, forced colours, Probe's own AAA scan of the changed page, and screenshots for the PR. Use this whenever you change anything under web/ (a component, a page, CSS, wording in words.ts, a lib/ helper the UI shows), before opening or updating a PR for it, or when asked to "check", "test", "verify" or "show" a website change — even a one-line CSS fix, because this site must pass its own audit at AAA.
---

# Verify a website change

The website is WCAG Checker's own shop window, and it is held to WCAG 2.2 **AAA** (HANDOFF.md §2:
"the tool itself must pass its own audit at AAA"). Green unit tests prove the logic; they do
not prove a page works for a keyboard or screen reader user. Do every step that applies, in
order, and write in the PR which ones you did. Work from `web/` unless a step says otherwise.

## 1. The fast checks

```bash
npm run check        # Prettier, ESLint (jsx-a11y strict), Stylelint tokens, suppressions, types, Vitest
```

If a check fails, fix the code, never the check (ENGINEERING.md §7; `npm run check:suppressions`
refuses `eslint-disable`, `@ts-expect-error` and `.only`). A new behaviour needs a Vitest test
that fails without the change; logic belongs in `web/src/lib/`, where it can be unit tested.

## 2. Both builds and the browser tests

```bash
npm run build && npm run build:scan     # out/ (scan box off) and out-scan/ (against the mock API)
CI=1 npx playwright test                # all specs; or one: CI=1 npx playwright test tests/e2e/faq.spec.ts
```

`CI=1` makes Playwright start its own servers on 3100, 3101 and 3199 instead of reusing ones
another checkout left running (so only one such run per machine at a time). Install the browser
once with `npx playwright install chromium`, with `PLAYWRIGHT_BROWSERS_PATH` set to a folder of
your own (web/README.md, "CI") so it doesn't replace the Chromium the Java engine uses; keep it
set when you run the tests or `./check.sh web-build`, which uses whatever it is set to. A new page or state needs a spec in `web/tests/e2e/`
that checks roles and names, not CSS classes, and a place in the layout-shift specs.

## 3. Use it for real

Serve the build and open the page you changed: `npm run serve` (out/ on http://127.0.0.1:3000),
or for the scan flow `npm run mock-api` with `node scripts/serve.mjs out-scan 3101` (3101 is one
of the origins the mock API allows by CORS; on any other port every scan request is refused, and
you would be testing the error state). Drive it with
the `run` or `agent-browser` skill, or a short Playwright script, and check:

- **Keyboard sweep.** From the address bar, Tab through the whole page, then Shift+Tab back. The
  first stop is the skip link and it lands on the page's `h1`; every stop shows the 3px focus ring and is
  never hidden under the sticky header; the order follows the page; Enter and Space work on
  every control; Escape closes the narrow header's menu and returns focus to its button; nothing
  traps focus.
- **The accessibility tree.** `await page.locator("body").ariaSnapshot()` (or the browser's
  accessibility pane): one `heading` level 1, no skipped levels, every control has a name that
  includes its visible label, landmarks are `banner`, `navigation`, `main`, `contentinfo`, and a
  copy or scan update is announced by a live region.
- **Reflow and zoom.** `npm run test:every-page` checks every page at 400% zoom, with large text on a
  small phone and with the keyboard; add a new page to `web/tests/pages.ts`. By eye: a 320px-wide window has no sideways scroll (`document.documentElement.scrollWidth <= 320`),
  and at 200% zoom nothing is cut off or overlaps. In a script, 200% of a 1280px window is a
  640px-wide viewport (a device scale factor alone doesn't zoom); by hand, Ctrl/Cmd and + to 200%.
- **Motion and colours.** With `reducedMotion: "reduce"` nothing animates; with
  `forcedColors: "active"` every boundary, focus ring and selected state is still visible.
- **Targets.** Controls are at least 44 by 44 CSS pixels (`--target`); on a phone, 52px.

## 4. Probe's own scan

The site must pass Probe at AAA. Scan the pages you changed with the jar from this checkout (JDK
25 as `JAVA_HOME`; build it with `cd service && ./mvnw -B -q package -DskipTests`):

```bash
java -jar ../service/target/probe-service-*.jar http://127.0.0.1:3000/<page>/ --screenshot page.jpg > page.json
```

Any failure in `page.json` is a bug in the change. To scan every page CI scans, run
`./check.sh web-build audit` from the repository root. A new page or view goes into
`.github/scripts/self-audit-urls.txt` in the same change, or CI never scans it.

## 5. What goes in the PR

- Screenshots: desktop (1280 wide) and phone (390 wide) of what changed, before and after.
- The list of checks above you ran, and which you could not (no screen reader here, say so).
- When the change adds or reworks a control, a dialog, a form or a live update: on Windows, run
  `web/scripts/nvda-pass.mjs` (ENGINEERING.md §6; add a step for the new control first) and put
  what NVDA said in the PR. Warn the person first: a Chromium window takes the foreground for
  about three minutes. Before a release, ask a person to run the VoiceOver steps and NVDA's own
  browse-mode keys, which the script can't press. An automated scan can't show a page is
  accessible; it shows what was measured.
