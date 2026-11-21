# Probe

Probe measures text contrast on web pages against WCAG 2.2, at AA and AAA, in a real
Chromium. For each failure it lists the closest colour that meets the ratio, after applying
that colour in the page and measuring it again.

An automated scan can't show a page is accessible. It shows what was measured.

Every result falls into one of three groups:
- **Failed:** measured, misses a level, with fixes.
- **Needs a human:** measured, but a person must judge, for example text over a gradient.
- **Not tested:** not measured, each with its reason.

## GitHub Action

```yaml
jobs:
  contrast:
    runs-on: ubuntu-24.04
    steps:
      - uses: actions/checkout@v7
      # Build and serve your site however you normally do, for example:
      - run: npm ci && npm run build && (npx serve dist -l 3000 &) && sleep 2
      - uses: JordanGrieve/AAA-Probe@v0.1.0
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
| `fail-on` | `AAA` | `AAA` fails the job on anything that misses 1.4.6 or 1.4.3. `AA` fails it only on misses of 1.4.3. `never` only reports. |
| `timeout` | `120s` | Per-page deadline. After it, that page's browser is killed and the page counts as not scanned. |
| `artifact-name` | `probe-reports` | Artifact that holds each page's JSON report. Set it to empty to skip the upload. |

**What fails the job:**
- any failure at the `fail-on` level;
- any page that could not be scanned, even with `fail-on: never`, because a scan that didn't happen must not look like one that found nothing.

"Needs a human" and "not tested" never fail the job.

**Outputs:** `pages`, `unscanned`, `failed`, `failing` (failures at the `fail-on` level), `needs-human`, `not-tested`, `results-dir`.

**Results:**
- **Job summary:** totals, then each failure with its fixes.
- **Artifact:** the full JSON reports.

The first run builds the engine and downloads Chromium, which takes a few minutes. Later runs use the cache.

## Command line

You need Java 25. Run these from `service/`:

```sh
./mvnw -B package                       # builds target/probe-service-*.jar
java -jar target/probe-service-*.jar https://example.com > report.json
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

## Development

- `HANDOFF.md` is the brief.
- `.claude/skills/project-structure` shows where things go.
- `AUDIT-REPORT.md` is the last code audit.
- CI runs `./mvnw -B verify` and runs the action against fixture pages (`.github/workflows/action-test.yml`).
