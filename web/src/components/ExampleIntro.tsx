// The introduction above a bundled example report (design B): what the example is, how to
// get a report of your own, and an illustration of a site design (labelled as one). It holds the page's h1; the report's
// own header (CompactReportHeader) is one line under it.

import { ButtonLink } from "./ui/Button";

export function ExampleIntro({ scanOn }: { scanOn: boolean }) {
  return (
    <section className="example-intro print-hidden" aria-labelledby="example-heading">
      <div className="page example-intro-inner" data-lift>
        <div className="example-intro-text">
          <p className="eyebrow">Example report</p>
          <h1 id="example-heading" className="display-heading">
            See what a scan shows
          </h1>
          <p className="lead">
            A scan of a demo page built to show each kind of result: what failed, with a fix checked in the page, what a
            person must judge, and what wasn&rsquo;t tested.
          </p>
          {/* With the hosted scan off, the box it goes to can't take focus. */}
          {scanOn && (
            <div className="button-row">
              <ButtonLink href="/#scan-url" variant="primary" className="wide-on-phone">
                Scan your own page
              </ButtonLink>
            </div>
          )}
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
