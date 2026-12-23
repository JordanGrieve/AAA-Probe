# WCAG Checker

A free web accessibility checker that tests a page against WCAG 2.2 at levels A, AA and AAA,
measures colour contrast from the real pixels, and checks every fix it suggests in the page
before showing it.

**Live:** https://www.wcagchecker.dev

![An example WCAG Checker report: the page's details, tabs for Overview, What to fix first, Failed, Needs a human, Not tested, Page structure, Keyboard, Narrow screen and Coverage, and the first fix group](docs/images/report.png)

The engine inside it is called **Probe**. It is a Java service that drives a real Chromium. The
same engine runs behind the website, as a command-line tool, and in this repository's CI, where
it scans the site itself.

## About

Most automated accessibility checkers read colours from the CSS and report a list of rule IDs.
That misses text on images and gradients, and it leaves people to guess at a fix. WCAG Checker
is built for designers, developers and content editors who need to know what to change:

- **Contrast from pixels, with fixes that were tested.** Probe measures the ground behind each
  piece of text from a screenshot. For each failure it looks for the closest colour that meets the
  ratio. If there is one, it applies that colour in the page and measures again before
  suggesting it.
- **What to fix first.** Failures are grouped so that, where possible, one change clears each
  group. For example, one replacement colour for every piece of text that uses the same grey.
- **More than a rule list.** Alongside axe-core's rules, Probe has its own checks:
  - it tabs through the page and photographs each focus stop;
  - it checks that labels match accessible names, for voice control;
  - it checks the page at 320px wide (reflow);
  - it lists headings and landmarks, and flags alt text that looks wrong.
- **Honest about its limits.** Every result is **Failed**, **Needs a human** or **Not tested**.
  The coverage tab shows how far automation reached each of the 86 WCAG 2.2 criteria. There is
  no score and no badge, because an automated scan can't show a page is accessible. Tests fail
  the build if any wording claims otherwise.
- **A prompt for your coding agent.** Each report can be downloaded or copied as a Markdown
  prompt listing its failures and its needs-a-human items.

[docs/report.md](docs/report.md) explains what each check measures and how the report is laid
out.

## Interesting decisions

- **A fix is only shown once it has been measured in the page.** Contrast is calculated from
  rendered pixels, because CSS colours don't say what sits behind text on an image, a gradient
  or a translucent layer. A suggested colour is applied in the page and measured again before
  it is shown.
- **Scanning other people's pages safely, on a small budget.**
  - The API and worker run on Google Cloud Run and scale to zero. Neon Postgres holds the queue
    and pauses when idle.
  - Chromium reaches the web only through an egress proxy (Stripe's Smokescreen), which refuses
    private, loopback and cloud metadata addresses.
  - Each address, each site and the whole service have scan limits, and a cost stop closes the
    API when spending passes 80% of the monthly budget.
  - [deploy/README.md](deploy/README.md) has the details and the reasons.
- **The site is held to the standard it checks.** On every release, CI builds the website and
  scans each page and report view with Probe at level AAA. Any failure fails the build.
  Browser tests also cover keyboard use, 320px reflow, touch target size, reduced motion,
  forced colours and layout shift.

## Tech stack

| Part | Built with |
|---|---|
| Engine, CLI, API and worker ([`service/`](service/)) | Java 25, Spring Boot 4.2, Playwright for Java (Chromium), Flyway |
| In-page checks ([`probes/`](probes/)) | Plain JavaScript run in the page, and axe-core 4.14.1 |
| Website ([`web/`](web/)) | Next.js 16 and React 19 as a static export, plain CSS on design tokens, no UI framework |
| Data | PostgreSQL (Neon in production) |
| Hosting | Vercel (website), Google Cloud Run (API and worker), Cloudflare Turnstile (bot check) |
| Quality | JUnit and Testcontainers, Vitest, Playwright, ESLint, Stylelint, Prettier, GitHub Actions |

## Getting started

You need:

- JDK 25 for the engine;
- Node.js 22 or later for the website;
- Docker, only to run the hosted scanner or the engine's full test suite.

### Scan a page from the command line

Run these from `service/`, in Git Bash or another POSIX shell. Install Playwright's Chromium
once:

```bash
./mvnw -B -q compile exec:java -Dexec.mainClass=com.microsoft.playwright.CLI -Dexec.args="install chromium"
```

Build the jar:

```bash
./mvnw -B -q package -DskipTests
```

Scan a page. The JSON report goes to stdout, and `--screenshot` saves the page as it was
measured:

```bash
java -jar target/probe-service-0.2.0.jar https://example.com/ --screenshot report.jpg > report.json
```

[docs/cli.md](docs/cli.md) covers exit codes, scanning several pages with `probe summary`, and
recording decisions on findings.

### Run the website

Run these from `web/`. Install the dependencies:

```bash
npm ci
```

Start the development server at http://localhost:3000:

```bash
npm run dev
```

The example reports work straight away. The scan box stays switched off until
`NEXT_PUBLIC_PROBE_API` points at a running API. [web/README.md](web/README.md) explains how to
connect one.

### Run the hosted scanner

The API and worker need Postgres in Docker. [service/README.md](service/README.md) walks through
starting them locally and scanning a page through the API.

## Configuration

The website reads these at build time:

| Variable | Required | What it does |
|---|---|---|
| `NEXT_PUBLIC_PROBE_API` | No | The hosted scanner's API address. Unset, the scan box is shown switched off. |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY` | No | Cloudflare Turnstile's public site key for the bot check. Unset, there is no bot check. |

`NEXT_PUBLIC_TURNSTILE_SCRIPT` and `PROBE_EXPORT_DIR` are also read, but only by the tests and
the scan build (`npm run build:scan`).

The scanner's settings (database, allowed origins, limits) are listed in
[service/README.md](service/README.md) and [deploy/README.md](deploy/README.md).

## Scripts

Run the website's scripts from `web/`:

| Command | What it does |
|---|---|
| `npm run dev` | Starts the development server |
| `npm run build` | Builds the static site into `out/` |
| `npm run check` | Runs formatting, lint, CSS lint, the suppression check, type checking and unit tests |
| `npm run test:e2e` | Runs the Playwright browser tests (build first; see [web/README.md](web/README.md)) |

Run the repository-wide checks from the root:

| Command | What it does |
|---|---|
| `./check.sh` | Runs every check: repo rules, deploy scripts, the website, the engine and the self-audit |
| `./check.sh --quick` | Runs the fast checks that run on every pull request |
| `./check.sh --changed` | Runs the checks for what the current branch changed |
| `./check.sh --list` | Lists what each area runs |

## Project structure

```text
service/    Java engine: the CLI, the HTTP API and the queue worker (one jar)
probes/     JavaScript run inside the scanned page, each with its own self-test pages
content/    Probe's own words: rule explanations and the WCAG 2.2 coverage map
schema/     JSON Schemas for the report and the decisions file
web/        The website: a static Next.js site
deploy/     Scripts and config for Google Cloud Run, Neon, Vercel and the local proof run
docs/       What the report contains, and the command-line reference
```

## Deployment

Work lands on `staging` through pull requests, and reaches `main` in one release pull request
from `staging`. That release runs the full CI: every Java test, both website builds, the
browser tests, Probe's AAA scan of the site, and the deploy checks. Merging into `main` deploys
the website on Vercel. The scanner is released separately to Google Cloud Run, as described in
[deploy/README.md](deploy/README.md).

## Further reading

- [ENGINEERING.md](ENGINEERING.md): how work is done here. It covers the workflow, code
  standards, accessibility practice, testing and the definition of done.
- [web/STANDARDS.md](web/STANDARDS.md): the website's coding and accessibility standards, and
  the check that enforces each one.
- [web/SCREEN-READER.md](web/SCREEN-READER.md): what NVDA said on this site, step by step.
- [SECURITY.md](SECURITY.md): how to report a security problem.

## Third-party code

The engine uses [axe-core](https://github.com/dequelabs/axe-core) 4.14.1 (MPL 2.0), unmodified,
in `probes/vendor/axe-core/` with its licence. Its SHA-512 hash is pinned in a test, because
results can change between versions, so upgrading it has to be a deliberate change.

## Licence

Copyright Jordan Grieve. All rights reserved. The code is public so that it can be read, but it
is not licensed for reuse. axe-core, in `probes/vendor/axe-core/`, keeps its own MPL 2.0 licence.
