# Probe on the command line

Probe is the engine behind WCAG Checker. It runs from the command line as well as behind the website. What the report contains is in [report.md](report.md).

## Running it

You need Java 25. Run these from `service/`:

```sh
./mvnw -B package                       # builds target/probe-service-*.jar
java -jar target/probe-service-*.jar https://example.com > report.json
java -jar target/probe-service-*.jar https://example.com --screenshot report.jpg > report.json
java -jar target/probe-service-*.jar summary --fail-on AA results/
java -jar target/probe-service-*.jar summary --decisions ../probe-decisions.json results/
```

`probe <url>` prints one page's JSON report on stdout. Its shape is defined by
[`schema/report.schema.json`](../schema/report.schema.json) (JSON Schema 2020-12), and the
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
that should decide a CI job ([`.github/scripts/self-audit.sh`](../.github/scripts/self-audit.sh)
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

The file's shape is [`schema/decisions.schema.json`](../schema/decisions.schema.json):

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

