# Probe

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
[`content/rules.json`](content/rules.json): one entry for Probe's contrast check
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

The statuses and notes are in [`content/wcag.json`](content/wcag.json). Which rules check a
criterion comes from the rules' WCAG tags, not from a list kept by hand. Coverage is the honest
answer to "is that everything?": no, most criteria need a person.

Before measuring, Probe settles the page:
- It scrolls to the bottom and back, so sections that appear on scroll are shown.
- It waits up to 5 seconds for CSS animations and transitions to finish.
- It pauses animations that never end.

The report says what it did and where it fell short. Animations driven by JavaScript alone (`requestAnimationFrame`) can't be seen, so Probe can't wait for them.

## Decisions

Some findings need a person: Probe can't judge text over a photo, and a measurement can be wrong
for an element. Write your decisions on findings, each with a note saying why, in a
`probe-decisions.json` and commit it to your repository: git then records who made each decision
and when, with no accounts and no database. `probe summary --decisions probe-decisions.json`
applies them (see [Several pages](#several-pages-probe-summary)).

| Decision | On | Effect in `probe summary` |
|---|---|---|
| `meets`, `does-not-meet`, `not-applicable` | needs-a-human items | Listed as decided; counted out of `needs-human-open`. These never fail the job anyway. |
| `false-positive`, `not-applicable` | failed findings | Dismissed: the failure no longer fails the job. It is still counted in `failed`, still listed with the other failures, and listed again under "Dismissed by your decisions" with your note. |

- **One page only.** A decision names the page exactly as it was scanned (the URL given to Probe) and
  never applies to another page. To decide the same thing on several pages, record it on each.
- **Only while the element is unchanged.** Each decision keeps a fingerprint of what the finding
  saw (the text and its colours, or the element's markup). If the element changes, the decision
  is not applied, the finding counts again, and the summary lists it under "Decision needs a
  fresh look: the element changed".
- **Nothing is hidden.** Decisions that match no finding on their page are listed as "No longer
  found". Probe applies your decisions; it never makes one, and a dismissal is your call, not a
  finding that the element is fine.

The file's shape is [`schema/decisions.schema.json`](schema/decisions.schema.json):

```json
{
  "decisionsVersion": 1,
  "decisions": [
    {
      "page": "http://localhost:3000/",
      "key": "text-contrast|main > p.lede",
      "fingerprint": "Welcome back|#777777|#ffffff",
      "decision": "false-positive",
      "note": "The text sits on a dark hero image that loads after the scan.",
      "by": "Sam",
      "date": "2026-11-21"
    }
  ]
}
```

`key` is the finding's rule and selector, `<about.rule>|<selector>` from the report.
`fingerprint` is what the finding saw: for contrast, `<text>|<ink>|<ground>` (`worstGround` for
a needs-a-human item); for every other rule, the element's `html`. Copy both from the report.

**What `probe summary` prints** (Markdown): totals, then for each page:
- **What to fix first:** the failures grouped so that one change clears each group, one line
  per group, for example "Change `#9397ab` to `#abb0c4` (verified, AAA): clears 15 failures"
  or "Fix `image-alt` (1.1.1, A): 3 elements. Some images have no text alternative, …". Ranked
  by level (A, then AA, then AAA), then by how many failures the change clears. There is no score.
- one line on coverage, for example "Automated checks cover 34 of 86 WCAG 2.2 criteria at least
  in part; the other 52 need a person (see the report's coverage)."
- each failure: contrast failures with their fixes, other WCAG rules with axe-core's description.
- with a decisions file: what your decisions did on the page (dismissed, decided, needing a
  fresh look, not used, no longer found), each with its note.

## Command line

You need Java 25. Run these from `service/`:

```sh
./mvnw -B package                       # builds target/probe-service-*.jar
java -jar target/probe-service-*.jar https://example.com > report.json
java -jar target/probe-service-*.jar https://example.com --screenshot report.jpg > report.json
java -jar target/probe-service-*.jar summary --fail-on AA results/
java -jar target/probe-service-*.jar summary --decisions ../probe-decisions.json results/
```

`probe <url>` prints one page's JSON report on stdout. Its shape is defined by
[`schema/report.schema.json`](schema/report.schema.json) (JSON Schema 2020-12), and the
report's `schemaVersion` says which version of that shape it follows. Exit codes:

| Code | Meaning |
|---|---|
| 0 | Done |
| 1 | The page could not be loaded |
| 2 | Bad arguments, or a `--decisions` file that is missing or not valid (the message says what is wrong) |
| 3 | The page hit the deadline (`-Dprobe.timeout=60s`) |
| 4 | `probe summary` found failures at the `--fail-on` level |

### Several pages: `probe summary`

Scan each page in its own process (a page that hangs is then stopped at its own deadline
without losing the others) into one folder, numbered in scan order:

```
results/page-001.url    the URL
results/page-001.exit   the CLI's exit code
results/page-001.json   its stdout: the report (empty if the scan failed)
results/page-001.err    its stderr: why it failed, if it did
results/page-001.jpg    the screenshot (--screenshot)
```

`probe summary results/` then prints a Markdown summary of every page and exits with the code
that should decide a CI job ([`.github/scripts/self-audit.sh`](.github/scripts/self-audit.sh)
does all of this for Probe's own site). `--fail-on` says which failures count:

| `--fail-on` | Fails on |
|---|---|
| `AAA` (default) | any failure: contrast that misses 1.4.6 or 1.4.3, and every axe-core, keyboard and voice rule |
| `AA` | contrast that misses 1.4.3, and other rules at level A or AA |
| `never` | nothing: report only |

A page that could not be scanned fails the run even with `never`, because a scan that didn't
happen must not look like one that found nothing; so does a `--decisions` file that is there but
not valid. "Needs a human" and "not tested" never fail it.

### Screenshots

`--screenshot <file>` also saves one full-page screenshot as JPEG, taken after everything is measured. The report still goes to stdout.

- **The image:** the page as it was measured, at one pixel per CSS pixel (1280 wide). Pages taller than 15,000px are cut off there, and the report says so.
- **In the report:** `evidence` gives the image's file name (no folder, so keep the two together), its size and whether it was cut off.
- **Boxes:** each contrast and axe-core finding gets a `box`: where its element sits on the image. It is `null` for an element inside an iframe or shadow root, an element with no size, or one below the cut.
- **Without the option:** no screenshot is taken, and `evidence` and every `box` are `null`.

**Privacy:** a screenshot shows whatever the page showed, which can include personal data (names, emails, account details). Probe writes it only to the file you name, next to the JSON report. Treat both the same way.

## Website

`web/` is a static site: a landing page at `/` with the hosted scan's box, the hosted scan's
reports (`/scan/`, `/r/`), and bundled example reports (`/example/`). Each report opens on five
charts of what was measured, then the scan conditions, what to fix first (with before and after
colour samples) and every finding, with the screenshot cropped around the element and outlined.
The overview ends with **Give this to your agent**: the report's failures and needs-a-human items
as a Markdown prompt for a coding agent, to download as a `.md` file or copy.

The site has no server code. CI runs Probe on the built site at `--fail-on AAA`
(`.github/workflows/web.yml`, with `.github/scripts/self-audit.sh`). See
[web/README.md](web/README.md) to run, test and build it.

## Hosted scanner

The same engine as an HTTP API with a Postgres queue and a worker: `POST /v1/audits` with a URL,
then poll `GET /v1/audits/{id}` for the report and screenshot. The website's scan box uses it. It
runs on Google Cloud Run ([deploy/README.md](deploy/README.md)); see
[service/README.md](service/README.md) to run it locally.

## Third-party code

Uses [axe-core](https://github.com/dequelabs/axe-core) 4.14.1 (MPL 2.0), unmodified, in
`probes/vendor/axe-core/` with its licence. Its SHA-512 is pinned in a test; upgrading it is a
deliberate change, because results can change between versions.

## Development

- `ENGINEERING.md` is how work is done here: the workflow, the code standard, the checks, the
  skills map and the definition of done. `AGENTS.md` and `CLAUDE.md` make every agent read it.
- `./check.sh` runs every check from the root (`--quick` for the fast ones, `--changed` for what
  a branch touches, `--list` for what each area runs).
- `HANDOFF.md` is the brief.
- `.claude/skills/project-structure` shows where things go.
- `web/STANDARDS.md` is the website's coding standards: semantic HTML, WCAG 2.2 AAA, design
  tokens only, reusing components, and which check (git hook or CI) enforces each. It also lists
  the agent skills in `.claude/skills/` used to review against them.
- `content/` holds Probe's own words: rule explanations (`rules.json`) and the WCAG 2.2 coverage
  map (`wcag.json`). Edit them like code: the tests check every axe rule has an entry, every
  WCAG 2.2 criterion is listed, statuses agree with the rules, and the wording never claims a
  page meets WCAG.
- `AUDIT-REPORT.md` is the first code audit (November 2026), kept as a record.
- `SECURITY.md` says how to report a security problem.
- The hosted scanner's tests start Postgres in Docker (Testcontainers), so Docker must be
  running for `./mvnw verify`.
- Work lands on `staging` (the default branch) through pull requests, and reaches `main` (which
  deploys the site) in one pull request from `staging`. Every pull request, and every merge into
  `staging`, runs `.github/workflows/checks.yml` (`./check.sh --quick`); the one into `main` also runs
  `./mvnw -B verify` (`.github/workflows/ci.yml`), the site's builds, browser tests and Probe's
  scan of the built site (`.github/workflows/web.yml`), and `.github/workflows/deploy-checks.yml`.
  A pull request into `staging` that changes the engine, or a Maven or npm dependency, runs
  `ci.yml` or `web.yml` as well (their "scope" jobs list the paths); a pip or Docker update gets
  the quick checks only. Both branches are protected; ENGINEERING.md §3 has the rules.
