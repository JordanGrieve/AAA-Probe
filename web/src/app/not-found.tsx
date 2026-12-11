import type { Metadata } from "next";
import { ScanBox } from "@/components/ScanBox";
import { ButtonLink } from "@/components/ui/Button";
import { Pause } from "@/components/ui/Pause";
import { SiteLink } from "@/components/ui/SiteLink";
import { EXAMPLE_PATH } from "@/lib/links";
import { scanApiBase } from "@/lib/scan-api";
import { OVERLAYS_PATH } from "@/lib/site";

export const metadata: Metadata = {
  // Next.js marks this page noindex itself.
  title: "Page not found",
};

const WAYS_ON = [
  { href: "/", label: "Home", note: "What WCAG Checker does" },
  { href: EXAMPLE_PATH, label: "Example report", note: "See what a scan shows" },
  { href: OVERLAYS_PATH, label: "Why not an overlay", note: "What they can’t fix, with the evidence" },
];

/** The logo's lens, drawn as the 0 of 404: a picture, so the heading beside it says what it means. */
function Lens() {
  return (
    <svg className="not-found-lens" viewBox="0 0 32 32" focusable="false">
      <circle cx="14" cy="14" r="9.4" fill="none" stroke="currentColor" strokeWidth="4.6" />
      <path d="M21 21l6 6.4" stroke="currentColor" strokeWidth="4.8" strokeLinecap="round" />
      <circle cx="14" cy="14" r="2.6" fill="currentColor" />
    </svg>
  );
}

/** A 4, as the display face draws it. */
function Four() {
  return (
    <svg className="not-found-digit" viewBox="0 0 174 205" focusable="false">
      <path d="M74 0l40 24-61 99 4 7h48V60h46v70h23v40h-23v35h-46v-35H0v-52z" />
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
    <>
      <section className="band band-deep" aria-labelledby="not-found-heading">
        <div className="container not-found">
          <p className="not-found-code" aria-hidden="true">
            <Four />
            <Lens />
            <Four />
          </p>
          <div>
            {/* Its lines are broken by hand, so it is three whichever font it is in: the display font
                arriving would otherwise move what is under it. */}
            <h1 id="not-found-heading" data-lift>
              We looked, <br />
              but this page <br />
              isn&rsquo;t here
            </h1>
            <p className="band-lead" data-lift>
              The address may be mistyped, or the page may have moved.
            </p>
          </div>
        </div>
      </section>
      <section className="band" aria-labelledby="ways-heading">
        <div className="container not-found-ways">
          <div data-lift>
            <h2 id="ways-heading">{api === null ? "Carry on from here" : "Scan a page instead"}</h2>
            {api === null ? (
              <p className="not-found-home">
                <ButtonLink href="/" variant="primary" size="large" className="wide-on-phone">
                  Go to the home page
                </ButtonLink>
              </p>
            ) : (
              <ScanBox api={api} id="lost" name="Scan a page" />
            )}
          </div>
          <nav aria-label="Other pages">
            <ul className="ruled not-found-links">
              {WAYS_ON.map(({ href, label, note }) => (
                <li key={href}>
                  <SiteLink className="way-on" href={href}>
                    <span>
                      <span className="way-on-label">
                        {label}
                        <Pause />
                      </span>
                      <span className="way-on-note">{note}</span>
                    </span>
                  </SiteLink>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </section>
    </>
  );
}
