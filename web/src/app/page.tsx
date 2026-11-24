import type { Metadata } from "next";
import Link from "next/link";
import { BarList, Donut } from "@/components/Dashboard";
import { FaqSection, FinalBand, LimitsSection, MeasuresSection, WaysSection, type Example } from "@/components/LandingSections";
import { ScanBox } from "@/components/ScanBox";
import { Swatch } from "@/components/Swatch";
import { failuresByLevel, measuredBars, topFixes } from "@/lib/charts";
import { KEYBOARD_EXAMPLE, examplePages } from "@/lib/example";
import type { Report } from "@/lib/report";
import { scanApiBase } from "@/lib/scan-api";
import { formatScanDate } from "@/lib/words";

export const metadata: Metadata = {
  title: "Probe: measure a web page against WCAG 2.2",
};

// A bundled example report: its coverage numbers are Probe's own reach (every report carries
// the same list of WCAG 2.2 criteria, the engine's content/wcag.json), and the dashboard beside
// the scan box is drawn from it, so no number on this page is made up. The example shown is the
// one with the most kinds of result (Failed, Needs a human, Not tested), then the most findings,
// so the preview shows each part of the ring.
function exampleToShow(): Example {
  const ranked = examplePages()
    .filter((page) => page.report !== null && page.key !== `example/${KEYBOARD_EXAMPLE}`)
    .map((page) => {
      const values = measuredBars(page.report!).map((b) => b.value);
      return { page, kinds: values.filter((v) => v > 0).length, total: values.reduce((a, b) => a + b, 0) };
    })
    .sort((a, b) => b.kinds - a.kinds || b.total - a.total);
  const best = ranked[0];
  if (best === undefined) {
    throw new Error("The bundled example reports are missing, so the landing page can't show their numbers.");
  }
  return { report: best.page.report!, href: `/${best.page.key}/`, imageUrl: best.page.imageUrl ?? "" };
}

// The landing page (FRONTEND-PLAN §5). Wording as HANDOFF §10: no verdict, no grade, no
// fear. NEXT_PUBLIC_PROBE_API is read at build time; it is written out in full so Next.js
// can put its value in.
export default function Home() {
  const api = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API);
  const shown = exampleToShow();
  const { report: example, href: exampleHref } = shown;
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

      <MeasuresSection example={shown} />
      <LimitsSection report={example} />
      <WaysSection api={api} exampleHref={exampleHref} />
      <FaqSection report={example} />
      <FinalBand api={api} />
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
          <Donut bars={measuredBars(report)} id="preview-donut" />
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
