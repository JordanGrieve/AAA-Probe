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
- **Job summary:** totals, then each failure: contrast failures with their fixes, other WCAG rules with axe-core's description.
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

`probe <url>` prints one page's JSON report on stdout. Exit codes:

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

## Third-party code

Uses [axe-core](https://github.com/dequelabs/axe-core) 4.14.1 (MPL 2.0), unmodified, in
`probes/vendor/axe-core/` with its licence. Its SHA-512 is pinned in a test; upgrading it is a
deliberate change, because results can change between versions.

## Development

- `HANDOFF.md` is the brief.
- `.claude/skills/project-structure` shows where things go.
- `AUDIT-REPORT.md` is the last code audit.
- CI runs `./mvnw -B verify` and runs the action against fixture pages (`.github/workflows/action-test.yml`).
