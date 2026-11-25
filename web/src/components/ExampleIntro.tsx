// The introduction above a bundled example report (design B): what the example is, the ways to
// get a report of your own, and an illustration of a site design (labelled as one). It holds the page's h1; the report's
// own header (ReportHeader, compact) is one line under it.
import Link from "next/link";
import { VIEWER_PATH } from "@/lib/links";

export function ExampleIntro() {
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
        {/* An illustration, not the scanned page: the caption says so, and the report below is the
            demo page's own, with its own screenshot in each finding. */}
        <figure className="band-shot example-intro-shot">
          <div className="shot-bar" aria-hidden="true">
            <span className="shot-dot" />
            <span className="shot-dot" />
            <span className="shot-dot" />
            <span className="shot-host">steller</span>
          </div>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            className="shot-image"
            src="/demo/steller.webp"
            srcSet="/demo/steller-720.webp 720w, /demo/steller.webp 1440w"
            sizes="(min-width: 56rem) 40rem, 100vw"
            width={1440}
            height={810}
            alt="The home page of Steller, a web design studio: a dark, starry page with a purple planet and the headline “Launch Your Brand Into the Digital Universe”."
          />
          <figcaption className="example-intro-caption">
            Illustration only: the report below is a scan of WCAG Checker&rsquo;s demo page, not of this design.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}
