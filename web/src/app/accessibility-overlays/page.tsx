import type { Metadata } from "next";
import { NumberedList } from "@/components/NumberedList";
import { OverlayDemo } from "@/components/OverlayDemo";
import { ButtonLink } from "@/components/ui/Button";
import { EXAMPLE_PATH } from "@/lib/links";
import { scanApiBase } from "@/lib/scan-api";
import { OVERLAYS_PATH, SITE_NAME, SITE_URL, pageMetadata } from "@/lib/site";

const TITLE = "Why we don’t recommend accessibility overlays and widgets";
const DESCRIPTION =
  "Accessibility overlays and widgets don’t change the code underneath. Why they don’t work, what the evidence says, and how to move away from one.";

export const metadata: Metadata = pageMetadata({
  path: OVERLAYS_PATH,
  title: TITLE,
  description: DESCRIPTION,
  type: "article",
});

/** When the page's facts were last checked against their sources. */
const CHECKED = "2026-11-25";
const CHECKED_TEXT = "25 November 2026";

/** What the evidence is: a figure (or a name), what it says, and where it comes from. */
interface Evidence {
  figure: string;
  /** What the figure is about, said with it: on its own it names no topic. */
  topic: string;
  says: string;
  href: string;
  /** The source, as its link says it: who published it, and when. */
  source: string;
}

const EVIDENCE: Evidence[] = [
  {
    figure: "$1 million",
    topic: "a penalty for claims about an overlay",
    says: "What accessiBe was ordered to pay over claims its tool could make any site meet WCAG.",
    href: "https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million",
    source: "US Federal Trade Commission order, 2025",
  },
  {
    figure: "About 2 in 3",
    topic: "practitioners who find overlays ineffective",
    says: "Accessibility practitioners who rated overlays not very or not at all effective.",
    href: "https://webaim.org/projects/practitionersurvey3/",
    source: "WebAIM survey, 2021",
  },
  {
    figure: "About 1 in 4",
    topic: "lawsuits against sites with a widget",
    says: "US digital accessibility lawsuits in 2024 against sites that had a widget installed.",
    href: "https://blog.usablenet.com/2024-digital-accessibility-lawsuit-report-relased-insights-for-2025",
    source: "UsableNet report, 2025",
  },
  {
    figure: "Over 1,000",
    topic: "people asking sites not to use overlays",
    says: "Practitioners and disabled people asking site owners not to use them.",
    href: "https://overlayfactsheet.com/",
    source: "Overlay Fact Sheet",
  },
  {
    figure: "European law",
    topic: "whether overlays meet it",
    says: "Overlays don’t meet it, say the European Disability Forum and the IAAP.",
    href: "https://www.edf-feph.org/publications/joint-statement-on-accessibility-overlays/",
    source: "EDF and IAAP joint statement, 2023",
  },
];

const REASONS = [
  {
    title: "It repeats what people already have",
    detail: "Browsers and devices already offer bigger text, higher contrast and reading aloud.",
  },
  {
    title: "It guesses",
    detail: "A script can’t know what an image or button means. A wrong guess is read out as if it were right.",
  },
  {
    title: "It can get in the way",
    detail:
      "Some clash with screen readers. Some detect assistive technology, which tells the vendor something about a visitor’s disability.",
  },
];

const STEPS = [
  { title: "Measure your main pages", detail: "Keep the overlay closed, as most visitors do." },
  { title: "Fix shared styles and components", detail: "One change to a colour or label can fix many pages." },
  {
    title: "Check what only a person can",
    detail: "Use a keyboard, a screen reader, and the page zoomed in four times.",
  },
  { title: "Remove the script", detail: "Scan again, and keep checking as you build." },
];

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: TITLE,
  description: DESCRIPTION,
  url: `${SITE_URL}${OVERLAYS_PATH}`,
  dateModified: CHECKED,
  inLanguage: "en-GB",
  publisher: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
  citation: EVIDENCE.map((e) => e.href),
};

// Wording as HANDOFF §10: no verdict about any page, no fear. The claims here are the sources',
// each linked where it is made. NEXT_PUBLIC_PROBE_API is read at build time, written out in full
// so Next.js can put its value in.
export default function Overlays() {
  const scanOn = scanApiBase(process.env.NEXT_PUBLIC_PROBE_API) !== null;
  return (
    <article aria-labelledby="overlays-heading">
      <script
        type="application/ld+json"
        // JSON.stringify can't close the script element itself: "<" is escaped.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA).replaceAll("<", "\\u003c") }}
      />
      <header className="hero">
        <div className="container">
          <h1 id="overlays-heading" className="hero-heading" data-lift>
            {TITLE}
          </h1>
          <p className="band-lead" data-lift>
            An overlay is a script that adds a button to every page and tries to repair problems as the page loads. It
            changes what one browser shows, not the code that screen readers and keyboards rely on.
          </p>
        </div>
      </header>

      <OverlayDemo />

      <section className="band" aria-labelledby="what-heading">
        <div className="container split">
          <h2 id="what-heading" data-lift>
            Why it doesn&rsquo;t work
          </h2>
          <ul className="ruled">
            {REASONS.map(({ title, detail }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{detail}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band band-last" aria-labelledby="evidence-heading">
        <div className="container">
          <h2 id="evidence-heading" data-lift>
            What the evidence says
          </h2>
          <p className="evidence-checked">Sources checked {CHECKED_TEXT}.</p>
          <ul className="ruled">
            {EVIDENCE.map(({ figure, topic, says, href, source }) => (
              <li key={href} className="split">
                <h3 className="evidence-figure">
                  {figure}
                  <span className="visually-hidden">: {topic}</span>
                </h3>
                <div>
                  <p className="evidence-says">{says}</p>
                  <a href={href} rel="noopener" className="target-link evidence-source">
                    {source}
                  </a>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="remove-heading">
        <div className="container split">
          <div data-lift>
            <h2 id="remove-heading">Moving away from one</h2>
            <p className="band-lead">
              Can&rsquo;t remove it yet? Start with the first three, and don&rsquo;t point to the overlay as proof.
            </p>
          </div>
          <NumberedList items={STEPS} />
        </div>
      </section>

      <section className="band band-deep band-call" aria-labelledby="start-heading">
        <div className="container">
          <h2 id="start-heading">Start by measuring your main pages</h2>
          <ButtonLink size="large" className="wide-on-phone" href={scanOn ? "/#scan-url" : EXAMPLE_PATH}>
            {scanOn ? "Scan a page" : "See an example report"}
          </ButtonLink>
        </div>
      </section>
    </article>
  );
}
