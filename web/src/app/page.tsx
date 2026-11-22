import type { Metadata } from "next";
import Link from "next/link";
import { BarList, Donut } from "@/components/Dashboard";
import { ScanBox } from "@/components/ScanBox";
import { Swatch } from "@/components/Swatch";
import { coverageBars, failuresByLevel, measuredBars, topFixes } from "@/lib/charts";
import { coverageSummary } from "@/lib/coverage";
import { examplePages } from "@/lib/example";
import { EXAMPLE_PATH, GITHUB_ACTION_URL, VIEWER_PATH } from "@/lib/links";
import type { Report } from "@/lib/report";
import { scanApiBase } from "@/lib/scan-api";
import { formatScanDate, levelsWords } from "@/lib/words";

export const metadata: Metadata = {
  title: "Probe: measure a web page against WCAG 2.2",
};

// A bundled example report: its coverage numbers are Probe's own reach (every report carries
// the same list of WCAG 2.2 criteria, the engine's content/wcag.json), and the dashboard beside
// the scan box is drawn from it, so no number on this page is made up. The example shown is the
// one with the most kinds of result (Failed, Needs a human, Not tested), then the most findings,
// so the preview shows each part of the ring.
function exampleToShow(): { report: Report; href: string } {
  const ranked = examplePages()
    .filter((page) => page.report !== null)
    .map((page) => {
      const values = measuredBars(page.report!).map((b) => b.value);
      return { page, kinds: values.filter((v) => v > 0).length, total: values.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.kinds - a.kinds || b.total - a.total);
  const best = ranked[0];
  if (best === undefined) {
    throw new Error("The bundled example reports are missing, so the landing page can't show their numbers.");
  }
  return { report: best.page.report!, href: `/${best.page.key}/` };
}

// The landing page (FRONTEND-PLAN §5). Wording as HANDOFF §10: no verdict, no grade, no
// fear. NEXT_PUBLIC_PROBE_API is read at build time; it is written out in full so Next.js
// can put its value in.
export default function Home() {
  const api = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API);
  const { report: example, href: exampleHref } = exampleToShow();
  const coverage = example.coverage;
  const summary = coverageSummary(coverage);
  const [checked, partly, notChecked] = coverageBars(coverage).bars.map((b) => b.value);
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-heading">
        <div className="container hero-inner">
          <div className="hero-text">
            <p className="eyebrow">Web accessibility checker</p>
            <h1 id="hero-heading">Measure a page against WCAG 2.2, and see how to fix what fails.</h1>
            <p className="lead">
              Probe measures contrast from real pixels, checks every fix in the page before suggesting it, and is plain
              about what still needs a person.
            </p>
            <ScanBox api={api} />
            <ul className="ticks">
              <li>Fixes verified in the page</li>
              <li>Needs a human, listed in full</li>
              <li>Counts, not a grade</li>
            </ul>
          </div>
          <Preview report={example} href={exampleHref} />
        </div>
      </section>

      <section className="band" id="how-it-works" aria-labelledby="measures-heading">
        <div className="container">
          <h2 id="measures-heading">What Probe measures</h2>
          <p className="section-lead">
            Three results of equal weight: what failed, what a person must judge, and what wasn&rsquo;t tested and why.
          </p>
          <ul className="feature-list">
            <li className="feature card">
              <span className="feature-num" aria-hidden="true">
                1
              </span>
              <h3>Colours measured from pixels</h3>
              <p>
                Text contrast is measured from what the browser draws, after the page has loaded and settled, not worked
                out from the CSS. Text on a gradient or an image is measured as it appears; where the background changes
                too much to decide, the text goes to a person.
              </p>
            </li>
            <li className="feature card">
              <span className="feature-num" aria-hidden="true">
                2
              </span>
              <h3>Every fix verified in the page</h3>
              <p>
                A suggested colour is put into the page and measured again before Probe shows it. A fix that
                doesn&rsquo;t reach the level is left out, and the report says why. Failures that one change would clear
                are grouped together.
              </p>
            </li>
            <li className="feature card">
              <span className="feature-num" aria-hidden="true">
                3
              </span>
              <h3>Other rules from axe-core</h3>
              <p>
                Probe also runs axe-core, the open-source rules engine, for things such as missing image text and
                buttons with no name. Each finding links to the rule it comes from.
              </p>
            </li>
            <li className="feature card">
              <span className="feature-num" aria-hidden="true">
                4
              </span>
              <h3>Three results of equal weight</h3>
              <p>
                Failed, Needs a human and Not tested. What automation couldn&rsquo;t decide, and what it skipped and why,
                are listed as fully as what failed.
              </p>
            </li>
          </ul>
        </div>
      </section>

      <section className="band band-white" aria-labelledby="limits-heading">
        <div className="container">
          <h2 id="limits-heading">What it can&rsquo;t tell you</h2>
          <p className="notice">{"An automated scan can't show a page is accessible. It shows what was measured."}</p>
          <p className="section-lead">
            WCAG 2.2 has {summary.total} criteria at {levelsWords(coverage.levels)} that can still be tested
            {summary.obsolete.length > 0 ? ` (${summary.obsolete.join(" and ")} is obsolete)` : ""}. Automated checks
            reach {summary.looked} of them at least in part. The other {summary.needPerson} need a person.
          </p>
          <ul className="coverage-numbers">
            <li className="card">
              <span className="bar-value">{checked}</span> checked by automation, with a person still checking what the
              note says
            </li>
            <li className="card">
              <span className="bar-value">{partly}</span> partly checked: automation finds some problems, and a person
              must still test them
            </li>
            <li className="card">
              <span className="bar-value">{notChecked}</span> not checked: only a person can test them
            </li>
          </ul>
          <p>Every report lists all of them, with what a person still needs to look at.</p>
        </div>
      </section>

      <section className="band" aria-labelledby="use-heading">
        <div className="container">
          <h2 id="use-heading">Ways to use it</h2>
          <ul className="feature-list">
            <li className="feature card">
              <h3>Scan a page here</h3>
              {api === null ? (
                <p>
                  The hosted scan is coming: paste an address into the box at the top. Until then,{" "}
                  <Link href={EXAMPLE_PATH}>the example report</Link> shows what you get.
                </p>
              ) : (
                <p>
                  Paste an address into the box at the top. <Link href={EXAMPLE_PATH}>The example report</Link> shows
                  what you get.
                </p>
              )}
            </li>
            <li className="feature card">
              <h3>In GitHub, with the Action</h3>
              <p>
                Scan your own pages on every pull request, and keep the reports.{" "}
                <a href={GITHUB_ACTION_URL}>How to set up the Probe GitHub Action</a>.
              </p>
            </li>
            <li className="feature card">
              <h3>Open a report file</h3>
              <p>
                Open a report, a folder of them, or the Action&rsquo;s <code>.zip</code> in your browser. Nothing is
                uploaded. <Link href={VIEWER_PATH}>Open a report</Link>.
              </p>
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}

/**
 * A small dashboard of an example report beside the scan box, as a report opens: what was
 * measured (the donut), failures by level, and the fix that clears the most. Real numbers only.
 */
function Preview({ report, href }: { report: Report; href: string }) {
  const fix = topFixes(report).bars[0];
  const group = fix?.group;
  return (
    <aside className="preview card" aria-labelledby="preview-heading">
      <div className="preview-head">
        <p className="preview-kicker">Example report</p>
        <p className="preview-title" id="preview-heading">
          {report.target.title}
        </p>
        <p className="preview-meta">
          Scanned {formatScanDate(report.target.scannedAt)} · {report.conditions.viewportWidth}×
          {report.conditions.viewportHeight}
        </p>
      </div>
      <div className="preview-board">
        <div role="group" className="preview-panel" aria-labelledby="preview-measured">
          <p className="preview-panel-title" id="preview-measured">
            What was measured
          </p>
          <Donut bars={measuredBars(report)} />
        </div>
        <div role="group" className="preview-panel" aria-labelledby="preview-levels">
          <p className="preview-panel-title" id="preview-levels">
            Failures by WCAG level
          </p>
          <BarList bars={failuresByLevel(report)} />
        </div>
        {fix !== undefined && group !== undefined && (
          <div role="group" className="preview-panel preview-panel-wide" aria-labelledby="preview-fix">
            <p className="preview-panel-title" id="preview-fix">
              Fix that clears the most
            </p>
            <div className="preview-fix">
              {group.kind === "contrast" && group.now[0] !== undefined && group.fixes[0]?.swatches[0] !== undefined && (
                <span className="fix-card-samples">
                  <Swatch {...group.now[0]} size="small" />
                  <span className="fix-card-arrow" aria-hidden="true">
                    →
                  </span>
                  <Swatch {...group.fixes[0].swatches[0]} size="small" />
                </span>
              )}
              <span className="preview-fix-text">
                <span className="preview-fix-title">{fix.label}</span>
                <span className="preview-fix-why">{group.affected}</span>
              </span>
              <span className="preview-fix-count">
                <span className="bar-value">{fix.value}</span>{" "}
                {fix.value === 1 ? "failure it clears" : "failures it clears"}
              </span>
            </div>
          </div>
        )}
      </div>
      <p className="preview-link">
        <Link href={href}>Open the example report</Link>
      </p>
    </aside>
  );
}
