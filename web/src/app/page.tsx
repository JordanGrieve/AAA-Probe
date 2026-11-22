import type { Metadata } from "next";
import Link from "next/link";
import { ScanBox } from "@/components/ScanBox";
import { coverageBars } from "@/lib/charts";
import { coverageSummary } from "@/lib/coverage";
import { examplePages } from "@/lib/example";
import { EXAMPLE_PATH, GITHUB_ACTION_URL, VIEWER_PATH } from "@/lib/links";
import { scanApiBase } from "@/lib/scan-api";
import { levelsWords } from "@/lib/words";

export const metadata: Metadata = {
  title: "Probe: measure a web page against WCAG 2.2",
};

// The coverage numbers come from the bundled example report: every report carries the same
// list of WCAG 2.2 criteria (the engine's content/wcag.json), so they are Probe's own reach.
function probeCoverage() {
  const report = examplePages()[0]?.report ?? null;
  if (report === null) {
    throw new Error("The bundled example report is missing, so the coverage numbers can't be shown.");
  }
  return report.coverage;
}

// The landing page (FRONTEND-PLAN §5). Wording as HANDOFF §10: no verdict, no grade, no
// fear. NEXT_PUBLIC_PROBE_API is read at build time; it is written out in full so Next.js
// can put its value in.
export default function Home() {
  const api = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API);
  const coverage = probeCoverage();
  const summary = coverageSummary(coverage);
  const [checked, partly, notChecked] = coverageBars(coverage).bars.map((b) => b.value);
  return (
    <div className="landing">
      <section className="hero" aria-labelledby="hero-heading">
        <h1 id="hero-heading">Probe</h1>
        <p className="lead">
          Probe checks a web page against WCAG 2.2 at levels A, AA and AAA. It shows what it measured, what still needs a
          person, and fixes it has checked in the page itself.
        </p>
        <ScanBox api={api} />
      </section>

      <section aria-labelledby="measures-heading">
        <h2 id="measures-heading">What Probe measures</h2>
        <ul className="feature-list">
          <li>
            <h3>Colours measured from pixels</h3>
            <p>
              Text contrast is measured from what the browser draws, after the page has loaded and settled, not worked out
              from the CSS. Text on a gradient or an image is measured as it appears; where the background changes too much
              to decide, the text goes to a person.
            </p>
          </li>
          <li>
            <h3>Every fix verified in the page</h3>
            <p>
              A suggested colour is put into the page and measured again before Probe shows it. A fix that doesn&rsquo;t
              reach the level is left out, and the report says why. Failures that one change would clear are grouped
              together.
            </p>
          </li>
          <li>
            <h3>Other rules from axe-core</h3>
            <p>
              Probe also runs axe-core, the open-source rules engine, for things such as missing image text and buttons
              with no name. Each finding links to the rule it comes from.
            </p>
          </li>
          <li>
            <h3>Three results of equal weight</h3>
            <p>
              Failed, Needs a human and Not tested. What automation couldn&rsquo;t decide, and what it skipped and why, are
              listed as fully as what failed.
            </p>
          </li>
        </ul>
      </section>

      <section aria-labelledby="limits-heading">
        <h2 id="limits-heading">What it can&rsquo;t tell you</h2>
        <p className="notice">{"An automated scan can't show a page is accessible. It shows what was measured."}</p>
        <p>
          WCAG 2.2 has {summary.total} criteria at {levelsWords(coverage.levels)} that can still be tested
          {summary.obsolete.length > 0 ? ` (${summary.obsolete.join(" and ")} is obsolete)` : ""}. Automated checks reach{" "}
          {summary.looked} of them at least in part. The other {summary.needPerson} need a person.
        </p>
        <ul className="coverage-numbers">
          <li>
            <span className="bar-value">{checked}</span> checked by automation, with a person still checking what the note
            says
          </li>
          <li>
            <span className="bar-value">{partly}</span> partly checked: automation finds some problems, and a person must
            still test them
          </li>
          <li>
            <span className="bar-value">{notChecked}</span> not checked: only a person can test them
          </li>
        </ul>
        <p>Every report lists all of them, with what a person still needs to look at.</p>
      </section>

      <section aria-labelledby="use-heading">
        <h2 id="use-heading">Ways to use it</h2>
        <ul className="feature-list">
          <li>
            <h3>Scan a page here</h3>
            {api === null ? (
              <p>
                The hosted scan is coming: paste an address into the box at the top. Until then,{" "}
                <Link href={EXAMPLE_PATH}>the example report</Link> shows what you get.
              </p>
            ) : (
              <p>
                Paste an address into the box at the top. <Link href={EXAMPLE_PATH}>The example report</Link> shows what
                you get.
              </p>
            )}
          </li>
          <li>
            <h3>In GitHub, with the Action</h3>
            <p>
              Scan your own pages on every pull request, and keep the reports.{" "}
              <a href={GITHUB_ACTION_URL}>How to set up the Probe GitHub Action</a>.
            </p>
          </li>
          <li>
            <h3>Open a report file</h3>
            <p>
              Open a report, a folder of them, or the Action&rsquo;s <code>.zip</code> in your browser. Nothing is
              uploaded. <Link href={VIEWER_PATH}>Open a report</Link>.
            </p>
          </li>
        </ul>
      </section>
    </div>
  );
}
