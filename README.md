# Probe

Probe checks web pages against WCAG 2.2, at A, AA and AAA, in a real Chromium.

- **Contrast**, measured by Probe from the pixels behind the text. For each failure it lists
  the closest colour that meets the ratio, after applying that colour in the page and
  measuring it again.
- **The other WCAG rules axe-core can check** (alt text, names, labels and so on), with axe's
  description of each problem. Probe does not compute fixes for these yet. axe's own contrast
  rules are off: contrast comes from Probe's measurement only.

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
- **Other WCAG rules:** one group per axe-core rule, with every element that fails it. These
  have no computed fix.

Every finding and fix group carries **`about`**: what its rule means in plain words, who it
affects and who usually makes the change (design, development and/or content), with the WCAG
criteria. For example, for `image-alt`: "Some images have no text alternative, so what they show
or do is lost to anyone who cannot see them", affecting "people who are blind or use screen
readers, and people browsing with images turned off". It is copied into the report, so a report
explains itself. It explains the problem; it is never a fix. The text is Probe's own, kept in
[`content/rules.json`](content/rules.json): one entry for Probe's contrast check
(`text-contrast`) and one for each of the 65 axe-core rules Probe runs. A test runs axe-core and
fails if it runs a rule with no entry.

The report also has a **`coverage`** section: every WCAG 2.2 success criterion at A, AA and
AAA, with:
- `status`, how far automated checks reached it on this page:
  - `checked`: automation covers most of what it asks. Only text contrast (1.4.3 and 1.4.6),
    which Probe measures on all visible text, is marked this way, and even there the `note` lists
    what a person still checks (text in images, hover and focus states);
  - `partly-checked`: automation finds some failures, but a person must still test it (24
    criteria, from the axe-core rules tagged with them);
  - `not-checked`: only a person can test it. This is most of WCAG (60 criteria). A criterion
    whose rules did not run on the page is also `not-checked`;
  - `obsolete`: 4.1.1 Parsing, which WCAG 2.2 removed;
- `note`: what a person still needs to check;
- `rules`: the rules that ran for it on this page;
- `failed` and `needsHuman`: how many findings on the page are against it.

The statuses and notes are in [`content/wcag.json`](content/wcag.json). Which rules check a
criterion comes from the rules' WCAG tags, not from a list kept by hand. Coverage is the honest
answer to "is that everything?": no, most criteria need a person.

Before measuring, Probe settles the page:
- It scrolls to the bottom and back, so sections that appear on scroll are shown.
- It waits up to 5 seconds for CSS animations and transitions to finish.
- It pauses animations that never end.

The report says what it did and where it fell short. Animations driven by JavaScript alone (`requestAnimationFrame`) can't be seen, so Probe can't wait for them.

## GitHub Action

```yaml
jobs:
  probe:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      # Build and serve your site however you normally do, for example:
      - run: npm ci && npm run build && (npx serve dist -l 3000 &) && sleep 2
      - uses: JordanGrieve/AAA-Probe@v0.2.0
        with:
          urls: |
            http://localhost:3000/
            http://localhost:3000/pricing
```

The action runs on your runner itself, so it can scan a site you started on `localhost`.
It needs a Linux runner.

| Input | Default | Meaning |
|---|---|---|
| `urls` | (required) | One URL per line: `http`, `https` or `file`. Blank lines and `#` comments are skipped. |
| `fail-on` | `AAA` | `AAA` fails the job on any failure: contrast that misses 1.4.6 or 1.4.3, and every axe-core rule. `AA` fails it only on contrast that misses 1.4.3 and axe-core rules at level A or AA. `never` only reports. |
| `timeout` | `120s` | Per-page deadline. After it, that page's browser is killed and the page counts as not scanned. |
| `artifact-name` | `probe-reports` | Artifact that holds each page's JSON report and screenshot. Set it to empty to skip the upload. |

**What fails the job:**
- any failure at the `fail-on` level;
- any page that could not be scanned, even with `fail-on: never`, because a scan that didn't happen must not look like one that found nothing.

"Needs a human" and "not tested" never fail the job.

**Outputs:** `pages`, `unscanned`, `failed`, `failing` (failures at the `fail-on` level), `needs-human`, `not-tested`, `results-dir`.

**Results:**
- **Job summary:** totals, then for each page:
  - **What to fix first:** the failures grouped so that one change clears each group, one line
    per group, for example "Change `#9397ab` to `#abb0c4` (verified, AAA): clears 15 failures"
    or "Fix `image-alt` (1.1.1, A): 3 elements. Some images have no text alternative, …". Ranked
    by level (A, then AA, then AAA), then by how many failures the change clears. There is no score.
  - one line on coverage, for example "Automated checks cover 26 of 86 WCAG 2.2 criteria at least
    in part; the other 60 need a person (see the report's coverage)."
  - each failure: contrast failures with their fixes, other WCAG rules with axe-core's description.
- **Artifact:** the full JSON reports, each with its page's screenshot (`page-001.json` and `page-001.jpg`). The screenshots can contain personal data shown on the page; see [Screenshots](#screenshots).

The first run builds the engine and downloads Chromium, which takes a few minutes. Later runs use the cache.

## Command line

You need Java 25. Run these from `service/`:

```sh
./mvnw -B package                       # builds target/probe-service-*.jar
java -jar target/probe-service-*.jar https://example.com > report.json
java -jar target/probe-service-*.jar https://example.com --screenshot report.jpg > report.json
java -jar target/probe-service-*.jar summary --fail-on AA results/
```

`probe <url>` prints one page's JSON report on stdout. Its shape is defined by
[`schema/report.schema.json`](schema/report.schema.json) (JSON Schema 2020-12), and the
report's `schemaVersion` says which version of that shape it follows. Exit codes:

| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | The page could not be loaded |
| 2 | Bad arguments |
| 3 | The page hit the deadline (`-Dprobe.timeout=60s`) |
| 4 | `probe summary` found failures at the `--fail-on` level |

### Screenshots

`--screenshot <file>` also saves one full-page screenshot as JPEG, taken after everything is measured. The report still goes to stdout.

- **The image:** the page as it was measured, at one pixel per CSS pixel (1280 wide). Pages taller than 15,000px are cut off there, and the report says so.
- **In the report:** `evidence` gives the image's file name (no folder, so keep the two together), its size and whether it was cut off.
- **Boxes:** each contrast and axe-core finding gets a `box`: where its element sits on the image. It is `null` for an element inside an iframe or shadow root, an element with no size, or one below the cut.
- **Without the option:** no screenshot is taken, and `evidence` and every `box` are `null`.

**Privacy:** a screenshot shows whatever the page showed, which can include personal data (names, emails, account details). Probe writes it only to the file you name, and the Action only to its results folder and the artifact in your own repository, the same places as the JSON report. Treat both the same way.

## Report viewer

`web/` is a static site that opens Probe's reports in the browser: a report and its
screenshot, a folder of them, or the `.zip` the Action uploads. It shows the scan conditions,
the three counts, what to fix first (with before and after colour samples) and every finding,
with the screenshot cropped around the element and outlined. There is also a bundled example
(`/example/`).

Reports are read in your browser and never uploaded: the site has no server code. CI runs
Probe on the built viewer at `fail-on: AAA` (`.github/workflows/web.yml`). See
[web/README.md](web/README.md) to run, test and build it.

## Third-party code

Uses [axe-core](https://github.com/dequelabs/axe-core) 4.14.1 (MPL 2.0), unmodified, in
`probes/vendor/axe-core/` with its licence. Its SHA-512 is pinned in a test; upgrading it is a
deliberate change, because results can change between versions.

## Development

- `HANDOFF.md` is the brief.
- `.claude/skills/project-structure` shows where things go.
- `content/` holds Probe's own words: rule explanations (`rules.json`) and the WCAG 2.2 coverage
  map (`wcag.json`). Edit them like code: the tests check every axe rule has an entry, every
  WCAG 2.2 criterion is listed, statuses agree with the rules, and the wording never claims a
  page meets WCAG.
- `AUDIT-REPORT.md` is the last code audit.
- CI runs `./mvnw -B verify` and runs the action against fixture pages (`.github/workflows/action-test.yml`).
  Both run only when the engine, the action or the schema change; changes to `web/` run `.github/workflows/web.yml`.
