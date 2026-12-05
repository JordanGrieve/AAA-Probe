import type { Metadata } from "next";
import { SiteLink } from "@/components/ui/SiteLink";
import { OVERLAYS_PATH, SITE_NAME, SITE_URL, pageMetadata } from "@/lib/site";

const TITLE = "Why we don’t recommend accessibility overlays and widgets";
const DESCRIPTION =
  "Accessibility overlays and widgets don’t change the code underneath. What the evidence says, how to work alongside one you already have, and how to remove it.";

export const metadata: Metadata = pageMetadata({
  path: OVERLAYS_PATH,
  title: TITLE,
  description: DESCRIPTION,
  type: "article",
});

/** When the page's facts were last checked against their sources. */
const CHECKED = "2026-11-25";
const CHECKED_TEXT = "25 November 2026";

interface Source {
  href: string;
  title: string;
  /** Who published it, and when. */
  by: string;
}

/** The sources the page's claims rest on, each linked where it is used. */
const FTC: Source = {
  href: "https://www.ftc.gov/news-events/news/press-releases/2025/04/ftc-approves-final-order-requiring-accessibe-pay-1-million",
  title: "FTC Approves Final Order Requiring accessiBe to pay $1 Million",
  by: "US Federal Trade Commission, April 2025",
};
const EDF: Source = {
  href: "https://www.edf-feph.org/publications/joint-statement-on-accessibility-overlays/",
  title: "Joint statement on accessibility overlays",
  by: "European Disability Forum and the International Association of Accessibility Professionals, May 2023",
};
const WEBAIM: Source = {
  href: "https://webaim.org/projects/practitionersurvey3/",
  title: "Survey of Web Accessibility Practitioners #3",
  by: "WebAIM, 2021",
};
const USABLENET: Source = {
  href: "https://blog.usablenet.com/2024-digital-accessibility-lawsuit-report-relased-insights-for-2025",
  title: "2024 digital accessibility lawsuit report",
  by: "UsableNet, 2025",
};
const FACT_SHEET: Source = {
  href: "https://overlayfactsheet.com/",
  title: "Overlay Fact Sheet",
  by: "Signed by more than 1,000 accessibility practitioners and people with disabilities",
};

/**
 * Further reading picked by the site's author. Each is listed under the sources; add an entry
 * here to list another article.
 */
const FURTHER_READING: Source[] = [];

const SOURCES = [FTC, EDF, WEBAIM, USABLENET, FACT_SHEET];

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@type": "Article",
  headline: TITLE,
  description: DESCRIPTION,
  url: `${SITE_URL}${OVERLAYS_PATH}`,
  dateModified: CHECKED,
  inLanguage: "en-GB",
  publisher: { "@type": "Organization", name: SITE_NAME, url: `${SITE_URL}/` },
  citation: SOURCES.map((s) => s.href),
};

/**
 * A source, by its title: in the sentence that makes its claim, or on its own in the list of
 * sources, where it is a target of its own size (target-link, 2.5.5).
 */
function Cite({ source, className }: { source: Source; className?: string }) {
  return (
    <a href={source.href} rel="noopener" className={className}>
      {source.title}
    </a>
  );
}

// Wording as HANDOFF §10: no verdict about any page, no fear. The claims here are the sources',
// each linked where it is made.
export default function Overlays() {
  return (
    <article className="container page-narrow article" aria-labelledby="overlays-heading">
      <script
        type="application/ld+json"
        // JSON.stringify can't close the script element itself: "<" is escaped.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA).replaceAll("<", "\\u003c") }}
      />
      <p className="eyebrow" data-lift>
        Accessibility overlays
      </p>
      <h1 id="overlays-heading" className="display-heading" data-lift>
        {TITLE}
      </h1>
      <p className="lead" data-lift>
        An accessibility overlay (also sold as a widget, toolbar or plugin) is a script added to a site that puts a
        button on every page and tries to repair problems as the page loads. It changes what one browser shows. It
        doesn&rsquo;t change the code that screen readers, keyboards and voice control rely on, so the problems are
        still there.
      </p>
      <p className="article-meta" data-lift>
        Sources checked {CHECKED_TEXT}.
      </p>

      <section aria-labelledby="what-heading" data-lift>
        <h2 id="what-heading">What an overlay can and can&rsquo;t do</h2>
        <ul>
          <li>
            <strong>Most of its buttons repeat what people already have.</strong> Bigger text, higher contrast, reading
            aloud and pausing animation are built into browsers and operating systems, set once and used on every site.
            People who need them have them set up already.
          </li>
          <li>
            <strong>Guessing isn&rsquo;t fixing.</strong> A script can guess a label for a button or a description for
            an image, but it can&rsquo;t know what the page means. A wrong guess is read out as if it were right.
          </li>
          <li>
            <strong>It can get in the way.</strong> Overlays that change the page for screen readers can clash with the
            screen reader itself, and some detect assistive technology, which tells the vendor something about a
            visitor&rsquo;s disability.
          </li>
          <li>
            <strong>The code underneath doesn&rsquo;t change.</strong> Anyone checking the page, or reading it without
            the script, meets the same problems.
          </li>
        </ul>
      </section>

      <section aria-labelledby="evidence-heading" data-lift>
        <h2 id="evidence-heading">What the evidence says</h2>
        <ul>
          <li>
            In April 2025 the US Federal Trade Commission ordered accessiBe to pay $1 million over claims that its
            automated tool could make any website meet WCAG. The order bars such claims without evidence (
            <Cite source={FTC} />
            ).
          </li>
          <li>
            The European Disability Forum and the International Association of Accessibility Professionals said in a
            joint statement that overlays don&rsquo;t meet European accessibility law and aren&rsquo;t an acceptable
            alternative to fixing the site (<Cite source={EDF} />
            ).
          </li>
          <li>
            In WebAIM&rsquo;s survey of accessibility practitioners, about two in three rated overlays, plugins and
            widgets not very or not at all effective (<Cite source={WEBAIM} />
            ).
          </li>
          <li>
            More than 1,000 of the US digital accessibility lawsuits filed in 2024, about a quarter of them, were
            against sites with an accessibility widget installed (<Cite source={USABLENET} />
            ).
          </li>
          <li>
            More than 1,000 practitioners and disabled people have signed the <Cite source={FACT_SHEET} />, which asks
            site owners not to use overlays.
          </li>
        </ul>
      </section>

      <section aria-labelledby="alongside-heading" data-lift>
        <h2 id="alongside-heading">If you already have one: working alongside it</h2>
        <p>Removing an overlay can wait on a contract or a decision. Until then:</p>
        <ol>
          <li>
            <strong>Test the page as most visitors get it,</strong> with the overlay closed. That is what a screen
            reader, a keyboard and a search engine meet.
          </li>
          <li>
            <strong>Fix problems in the site&rsquo;s own code,</strong> as if the overlay weren&rsquo;t there. Its
            repairs don&rsquo;t count towards fixing anything.
          </li>
          <li>
            <strong>Check it doesn&rsquo;t get in the way:</strong> tab through the page with it closed and open, and
            try a screen reader. The overlay&rsquo;s button should be reachable by keyboard and labelled.
          </li>
          <li>
            <strong>Don&rsquo;t point to it as proof.</strong> Your accessibility statement should describe the site,
            what you&rsquo;ve fixed and how to contact you, not the overlay.
          </li>
          <li>
            <strong>Ask the vendor what it collects,</strong> especially whether it detects assistive technology, and
            whether visitors can turn that off.
          </li>
        </ol>
      </section>

      <section aria-labelledby="remove-heading" data-lift>
        <h2 id="remove-heading">Moving away from an overlay</h2>
        <ol>
          <li>
            <strong>Measure your main pages first,</strong> so you know what the overlay was covering for.{" "}
            <SiteLink href="/#scan-url">Scan a page</SiteLink> with {SITE_NAME}: it lists what failed with a fix checked
            in the page, and every criterion a person needs to check.
          </li>
          <li>
            <strong>Fix the failures that clear the most first.</strong> Colour contrast and missing labels are often a
            few shared styles and components, so one change fixes many pages.
          </li>
          <li>
            <strong>Do the checks a person has to do:</strong> keyboard only, a screen reader, zoom the page to 400
            percent, and whether images and links say what they mean.
          </li>
          <li>
            <strong>Remove the overlay&rsquo;s script</strong> (and any plugin that adds it), then scan again to see the
            page without it.
          </li>
          <li>
            <strong>Keep going:</strong> check new pages and components as they are built, and ask disabled people to
            try the site.
          </li>
        </ol>
        <p>
          {/* Straight apostrophe: the wording check allows exactly the report's own notice. */}
          {"An automated scan can't show a page is accessible."} It shows what was measured, and lists what a person
          still needs to check.
        </p>
      </section>

      <section aria-labelledby="sources-heading" data-lift>
        <h2 id="sources-heading">Sources</h2>
        <ul className="article-sources">
          {SOURCES.map((s) => (
            <li key={s.href}>
              <Cite source={s} className="target-link" />
              <span className="article-source-by">{s.by}</span>
            </li>
          ))}
        </ul>
        {FURTHER_READING.length > 0 && (
          <>
            <h3>Further reading</h3>
            <ul className="article-sources">
              {FURTHER_READING.map((s) => (
                <li key={s.href}>
                  <Cite source={s} className="target-link" />
                  <span className="article-source-by">{s.by}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </article>
  );
}
