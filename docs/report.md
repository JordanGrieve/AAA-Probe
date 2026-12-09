# What a scan measures, and what the report contains

The engine behind WCAG Checker is called Probe. This page describes what it measures and how the report is organised. How to run it is in [cli.md](cli.md).

Probe checks web pages against WCAG 2.2, at A, AA and AAA, in a real Chromium.

- **Contrast**, measured by Probe from the pixels behind the text. For each failure it lists
  the closest colour that meets the ratio, after applying that colour in the page and
  measuring it again.
- **The other WCAG rules axe-core can check** (alt text, names, labels and so on), with axe's
  description of each problem. Probe does not compute fixes for these yet. axe's own contrast
  rules are off: contrast comes from Probe's measurement only.
- **Keyboard**, by pressing Tab through the page from the top, as a keyboard user does. At each
  stop Probe photographs the element with focus and without and compares them: nothing changed
  fails 2.4.7, an indicator smaller than a 2px outline or changing less than 3:1 fails 2.4.13
  (the ring the browser draws itself is exempt, as WCAG says). It checks nothing covers the
  focused element (2.4.11 wholly, 2.4.12 in part) and that focus never gets stuck going round
  a few controls when Tab and Escape are tried (2.1.2). It leaves to a person, as needs a
  human: things with a pointer cursor Tab never reaches (2.1.1), positive tabindex values and
  big jumps back up the page (2.4.3), and a skip link whose target is missing (2.4.1). The
  report keeps the order Tab took, with each stop's name and role.
- **Voice control**: form fields whose visible label isn't part of the name assistive
  technology and voice control get (2.5.3), so saying the label doesn't reach them. axe-core
  checks the same for buttons and links.

Names and roles come from Chromium's own accessibility tree. These checks measure what screen
readers and voice control rely on; they are not a screen reader or voice control run.

An automated scan can't show a page is accessible. It shows what was measured.

Every result falls into one of three groups:
- **Failed:** measured, misses a level, with a verified fix where Probe computes one (contrast).
- **Needs a human:** measured, but a person must judge, for example text over a gradient.
- **Not tested:** not measured, each with its reason.

The report also groups the failures into **fix groups** ("what to fix first"):
- **Contrast:** text in the same colour that misses the same level. Probe looks for one colour,
  same hue, that meets the level on every ground the text sits on, applies it to all of them
  at once and measures again. Text that misses AA is grouped at AA and gets a colour for AA and
  one for AAA; text that misses only AAA gets an AAA colour. When no one colour works (for
  example the same grey on a dark ground and a light one), the group says so and each element
  keeps its own fix.
- **Other WCAG rules:** one group per axe-core rule, and one per keyboard or voice rule, with
  every element that fails it. These have no computed fix.

Every finding and fix group carries **`about`**: what its rule means in plain words, who it
affects and who usually makes the change (design, development and/or content), with the WCAG
criteria. For example, for `image-alt`: "Some images have no text alternative, so what they show
or do is lost to anyone who cannot see them", affecting "people who are blind or use screen
readers, and people browsing with images turned off". It is copied into the report, so a report
explains itself. It explains the problem; it is never a fix. The text is Probe's own, kept in
[`content/rules.json`](../content/rules.json): one entry for Probe's contrast check
(`text-contrast`), one for each keyboard, voice, narrow-screen, page structure and alt text rule,
and one for each of the 65 axe-core rules Probe runs. A test runs axe-core and fails if it runs a rule with no entry.

The report also has a **`coverage`** section: every WCAG 2.2 success criterion at A, AA and
AAA, with:
- `status`, how far automated checks reached it on this page:
  - `checked`: automation covers most of what it asks. Only text contrast (1.4.3 and 1.4.6),
    which Probe measures on all visible text, is marked this way, and even there the `note` lists
    what a person still checks (text in images, hover and focus states);
  - `partly-checked`: automation finds some failures, but a person must still test it (32
    criteria, from the axe-core rules tagged with them and Probe's keyboard, voice, narrow-screen
    and page structure rules);
  - `not-checked`: only a person can test it. This is most of WCAG (52 criteria). A criterion
    whose rules did not run on the page is also `not-checked`;
  - `obsolete`: 4.1.1 Parsing, which WCAG 2.2 removed;
- `note`: what a person still needs to check;
- `rules`: the rules that ran for it on this page;
- `failed` and `needsHuman`: how many findings on the page are against it.

The statuses and notes are in [`content/wcag.json`](../content/wcag.json). Which rules check a
criterion comes from the rules' WCAG tags, not from a list kept by hand. Coverage is the honest
answer to "is that everything?": no, most criteria need a person.

Before measuring, Probe settles the page:
- It scrolls to the bottom and back, so sections that appear on scroll are shown.
- It waits up to 5 seconds for CSS animations and transitions to finish.
- It pauses animations that never end.

The report says what it did and where it fell short. Animations driven by JavaScript alone (`requestAnimationFrame`) can't be seen, so Probe can't wait for them.
