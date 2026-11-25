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
import { SITE_NAME, SITE_URL, pageMetadata } from "@/lib/site";
import { formatScanDate } from "@/lib/words";

export const metadata: Metadata = pageMetadata({
  path: "/",
  title: "WCAG Checker: free WCAG 2.2 accessibility and contrast checker",
  absoluteTitle: true,
  description:
    "Check a web page against WCAG 2.2 A, AA and AAA for free. Colour contrast measured from real pixels, even text on images, every fix tested in the page.",
});

/**
 * What the site is, for search engines (schema.org, as JSON-LD): the site, and the free web app
 * it offers. Only facts the page itself says: no ratings, no claims.
 */
const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, url: `${SITE_URL}/`, inLanguage: "en-GB" },
    {
      "@type": "WebApplication",
      "@id": `${SITE_URL}/#app`,
      name: SITE_NAME,
      url: `${SITE_URL}/`,
      applicationCategory: "DeveloperApplication",
      operatingSystem: "Any",
      browserRequirements: "Requires JavaScript",
      isAccessibleForFree: true,
      offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
      description:
        "A free WCAG 2.2 accessibility checker. It measures colour contrast from the pixels the browser draws, tests each suggested fix in the page, runs axe-core, walks the page with the keyboard, and lists what still needs a person.",
      featureList: [
        "WCAG 2.2 checks at levels A, AA and AAA",
        "Colour contrast measured from real pixels, including text on images and gradients",
        "Suggested colours tested in the page before they are shown",
        "Keyboard focus order and focus visibility",
        "axe-core rules",
        "A list of the criteria a person needs to check",
      ],
    },
  ],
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
      <script
        type="application/ld+json"
        // JSON.stringify can't close the script element itself: "<" is escaped below.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA).replaceAll("<", "\\u003c") }}
      />
      <section className="hero" aria-labelledby="hero-heading">
        <div className="container hero-inner">
          <div className="hero-text">
            <p className="eyebrow">Free WCAG 2.2 accessibility checker</p>
            <h1 id="hero-heading">Check a web page against WCAG 2.2, and see how to fix what fails.</h1>
            <p className="lead">
              WCAG Checker measures colour contrast from real pixels, even text on images, checks every fix in the page
              before suggesting it, and is plain about what still needs a person.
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
