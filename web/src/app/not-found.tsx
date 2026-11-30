import type { Metadata } from "next";
import Link from "next/link";
import { ScanBox } from "@/components/ScanBox";
import { ButtonLink } from "@/components/ui/Button";
import { EXAMPLE_PATH, VIEWER_PATH } from "@/lib/links";
import { scanApiBase } from "@/lib/scan-api";
import { OVERLAYS_PATH } from "@/lib/site";

export const metadata: Metadata = {
  // Next.js marks this page noindex itself.
  title: "Page not found",
};

/** The logo's lens, drawn as the 0 of 404: a picture, so the heading below says what it means. */
function Lens() {
  return (
    <svg className="not-found-lens" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="14" cy="14" r="9" fill="none" stroke="currentColor" strokeWidth="3.4" />
      <path d="M20.5 20.5l6.5 6.5" stroke="currentColor" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="14" cy="14" r="2.4" fill="currentColor" />
    </svg>
  );
}

// The page for an address the site doesn't have (out/404.html, which Vercel and
// scripts/serve.mjs send with status 404). It says so plainly and offers the ways on: a scan box
// when the hosted scan is on, otherwise a way home, then the site's main pages.
// NEXT_PUBLIC_PROBE_API is read at build time, written out in full so Next.js can put its value in.
export default function NotFound() {
  const api = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API);
  return (
    <section className="container not-found" aria-labelledby="not-found-heading">
      <p className="not-found-code" aria-hidden="true" data-lift>
        4<Lens />4
      </p>
      <p className="eyebrow" data-lift>
        Page not found
      </p>
      <h1 id="not-found-heading" className="display-heading" data-lift>
        We looked, but this page isn&rsquo;t here
      </h1>
      <p className="lead" data-lift>
        The address may be mistyped, or the page may have moved.{" "}
        {api === null ? "Carry on from one of these." : "Scan a page instead, or carry on from one of these."}
      </p>
      {api === null ? (
        <p>
          <ButtonLink href="/" variant="primary">
            Go to the home page
          </ButtonLink>
        </p>
      ) : (
        <ScanBox api={api} id="lost" name="Scan a page" />
      )}
      <nav aria-label="Other pages">
        <ul className="not-found-links">
          <li>
            <Link className="target-link" href="/">
              Home
            </Link>
          </li>
          <li>
            <Link className="target-link" href={VIEWER_PATH}>
              Open a report
            </Link>
          </li>
          <li>
            <Link className="target-link" href={EXAMPLE_PATH}>
              Example report
            </Link>
          </li>
          <li>
            <Link className="target-link" href={OVERLAYS_PATH}>
              Why not an overlay
            </Link>
          </li>
        </ul>
      </nav>
    </section>
  );
}
