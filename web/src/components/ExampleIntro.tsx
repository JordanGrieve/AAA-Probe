// The introduction above a bundled example report (design B): what the example is, the ways to
// get a report of your own, and the demo page's screenshot. It holds the page's h1; the report's
// own header (ReportHeader, compact) is one line under it.
import Link from "next/link";
import { VIEWER_PATH } from "@/lib/links";
import type { ViewPage } from "@/lib/view-page";

export function ExampleIntro({ page }: { page: ViewPage }) {
  const report = page.report;
  const shot = report !== null && report.evidence !== null && page.imageUrl !== null;
  return (
    <section className="example-intro print-hidden" aria-labelledby="example-heading">
      <div className="page example-intro-inner">
        <div className="example-intro-text">
          <p className="eyebrow">Example report</p>
          <h1 id="example-heading">See what a scan shows</h1>
          <p className="lead">
            A scan of a demo page built to show each kind of result: what failed, with a fix checked in the page, what a
            person must judge, and what wasn&rsquo;t tested.
          </p>
          <div className="button-row">
            <Link href="/#scan-url" className="button button-primary">
              Scan your own page
            </Link>
            <Link href={VIEWER_PATH} className="button">
              Open a report file
            </Link>
          </div>
        </div>
        {shot && (
          <figure className="band-shot example-intro-shot">
            <div className="shot-bar" aria-hidden="true">
              <span className="shot-dot" />
              <span className="shot-dot" />
              <span className="shot-dot" />
              <span className="shot-host">demo page</span>
            </div>
            {/* A plain img: the bundled screenshot, already at its own size. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="shot-image"
              src={page.imageUrl!}
              alt={`Screenshot of the demo page taken by the scan: the top of the page, as WCAG Checker saw it.`}
            />
          </figure>
        )}
      </div>
    </section>
  );
}
