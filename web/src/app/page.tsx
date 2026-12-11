import type { Metadata } from "next";
import { ContrastDemo } from "@/components/ContrastDemo";
import {
  AgentSection,
  FaqSection,
  FinalBand,
  LimitsSection,
  ResultsSection,
  type Example,
} from "@/components/LandingSections";
import { ScanBox } from "@/components/ScanBox";
import { examplePage } from "@/lib/example";
import { EXAMPLE_PATH } from "@/lib/links";
import { scanApiBase } from "@/lib/scan-api";
import { SITE_NAME, SITE_URL, pageMetadata } from "@/lib/site";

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

// The example report /example/ shows (DEFAULT_EXAMPLE, the one with every kind of result): its
// coverage numbers are WCAG Checker's own reach (every report carries the same list of WCAG 2.2
// criteria, the engine's content/wcag.json), and the results shown are its own, so no number on
// this page is made up. Its links go to /example/, where the same report is.
function exampleToShow(): Example {
  const page = examplePage();
  if (page.report === null) {
    throw new Error("The bundled example report is missing, so the landing page can't show its numbers.");
  }
  return { report: page.report, href: EXAMPLE_PATH, imageUrl: page.imageUrl ?? "" };
}

// The landing page (FRONTEND-PLAN §5). Wording as HANDOFF §10: no verdict, no grade, no
// fear. NEXT_PUBLIC_PROBE_API is read at build time; it is written out in full so Next.js
// can put its value in.
export default function Home() {
  const api = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API);
  const example = exampleToShow();
  return (
    <div className="landing">
      <script
        type="application/ld+json"
        // JSON.stringify can't close the script element itself: "<" is escaped below.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA).replaceAll("<", "\\u003c") }}
      />
      <section className="hero" aria-labelledby="hero-heading">
        <div className="container">
          <h1 id="hero-heading" className="hero-heading" data-lift>
            Find what fails WCAG 2.2 on your page, and the change that fixes it.
          </h1>
          <div className="hero-columns" data-lift>
            <ScanBox api={api} />
            <p className="hero-lead">
              A free checker for WCAG 2.2, the Web Content Accessibility Guidelines. Colour contrast is measured from
              the pixels on screen, even where text sits on a picture. Every fix is tried in your page and measured
              again before you see it.
            </p>
          </div>
        </div>
      </section>

      <ContrastDemo />
      <ResultsSection example={example} />
      <LimitsSection report={example.report} />
      <AgentSection example={example} />
      <FaqSection report={example.report} />
      <FinalBand api={api} exampleHref={example.href} />
    </div>
  );
}
