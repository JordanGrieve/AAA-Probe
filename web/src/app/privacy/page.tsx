import type { Metadata } from "next";
import { SiteLink } from "@/components/ui/SiteLink";
import { LIMIT_COUNTS_KEPT_DAYS, PRIVACY_CONTACT, PRIVACY_UPDATED_TEXT, REPORT_KEPT_DAYS, RUN_BY } from "@/lib/privacy";
import { PRIVACY_PATH, SITE_NAME, pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: PRIVACY_PATH,
  title: `Privacy: what ${SITE_NAME} keeps, and for how long`,
  absoluteTitle: true,
  description: `Who runs ${SITE_NAME}, what a scan keeps and for how long, who else handles it, and how to ask for your information or have it deleted.`,
});

interface Processor {
  name: string;
  does: string;
  notice: string;
  /** The link's words, naming whose notice it is. */
  noticeName: string;
}

/** Everyone else who handles information for the site, and their own privacy notices. */
const PROCESSORS: Processor[] = [
  {
    name: "Vercel",
    does: "hosts this website. It sees each visitor's IP address and browser to serve the pages and to keep out automated traffic, and may show a short check to a browser it isn't sure of.",
    notice: "https://vercel.com/legal/privacy-notice",
    noticeName: "Vercel’s privacy notice",
  },
  {
    name: "Google Cloud",
    does: "runs the scanner, in London. It keeps the scanner's logs for 30 days.",
    notice: "https://cloud.google.com/terms/cloud-privacy-notice",
    noticeName: "Google Cloud’s privacy notice",
  },
  {
    name: "Neon (part of Databricks)",
    does: "hosts the scanner's database, in London, where reports and the limits' counts are kept.",
    notice: "https://www.databricks.com/legal/privacynotice",
    noticeName: "Databricks’ privacy notice, which covers Neon",
  },
  {
    name: "Cloudflare Turnstile",
    does: "checks that a person, not a script, is starting a scan. It sees your IP address and some details of your browser.",
    notice: "https://www.cloudflare.com/turnstile-privacy-policy/",
    noticeName: "Cloudflare’s privacy notice for Turnstile",
  },
];

function Email() {
  return <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>;
}

// Wording as HANDOFF §10, as everywhere: plain, no verdicts. Each fact is in lib/privacy.ts, and
// its numbers are checked against the scanner's settings (tests/unit/privacy.test.ts).
export default function Privacy() {
  return (
    <article className="container page-narrow article" aria-labelledby="privacy-heading">
      <p className="eyebrow" data-lift>
        Privacy
      </p>
      <h1 id="privacy-heading" className="display-heading" data-lift>
        Privacy
      </h1>
      <p className="lead" data-lift>
        What {SITE_NAME} keeps when you use it, for how long, who else handles it, and how to ask for it or have it
        deleted.
      </p>
      <p className="article-meta" data-lift>
        Last updated {PRIVACY_UPDATED_TEXT}.
      </p>

      <section aria-labelledby="who-heading" data-lift>
        <h2 id="who-heading">Who runs {SITE_NAME}</h2>
        <p>
          {SITE_NAME} is run by {RUN_BY}, in the United Kingdom, who is responsible for the personal information this
          page describes (its &ldquo;controller&rdquo;, in data protection law). For anything about your information,
          email <Email />.
        </p>
      </section>

      <section aria-labelledby="short-heading" data-lift>
        <h2 id="short-heading">In short</h2>
        <ul>
          <li>No account, no sign-in, and no newsletter: {SITE_NAME} never asks for your name or email.</li>
          <li>{SITE_NAME} runs no analytics and no advertising, and sets no cookies of its own.</li>
          <li>
            A scan keeps the address you scan and what was found there for {REPORT_KEPT_DAYS} days. Your IP address is
            kept for no more than {LIMIT_COUNTS_KEPT_DAYS} days, only to stop one person using up everyone&rsquo;s
            scans.
          </li>
        </ul>
      </section>

      <section aria-labelledby="scan-heading" data-lift>
        <h2 id="scan-heading">Scanning a page</h2>
        <p>When you start a scan:</p>
        <ul>
          <li>
            <strong>The address you type</strong> is sent to the scanner. The scanner opens that page as a browser
            would, without signing in, measures it and takes screenshots of it. Anything the page shows to anyone is in
            the screenshots, so scan pages that are public.
          </li>
          <li>
            <strong>The report</strong>, with the page&rsquo;s address, what was found and the screenshots, is kept so
            its link works, and deleted after {REPORT_KEPT_DAYS} days. Anyone with the link can open it until then. It
            doesn&rsquo;t say who asked for it: your IP address is not stored with the report.
          </li>
          <li>
            <strong>Your IP address</strong> (or, for IPv6, the network it is part of) is counted against the scan
            limits: so many scans an hour and a day from each address and from each network. The counts are deleted once
            they are {LIMIT_COUNTS_KEPT_DAYS} days old.
          </li>
          <li>
            <strong>The scanner&rsquo;s logs</strong> record each page scanned and, if a request to it fails with an
            error, the IP address it came from. Google Cloud keeps them for 30 days.
          </li>
        </ul>
        <p>
          To have a report deleted sooner, email its link to <Email />.
        </p>
      </section>

      <section aria-labelledby="others-heading" data-lift>
        <h2 id="others-heading">Who else handles it</h2>
        <p>
          These companies handle information for {SITE_NAME}, only to provide their service, under their own data
          protection terms. Vercel and Cloudflare serve visitors from all over the world, so your request may be handled
          outside the UK, under the safeguards their terms set out.
        </p>
        <ul>
          {PROCESSORS.map((p) => (
            <li key={p.name}>
              <strong>{p.name}</strong> {p.does} <a href={p.notice}>{p.noticeName}</a>.
            </li>
          ))}
        </ul>
        <p>Nothing is sold, and nothing is shared with anyone else.</p>
      </section>

      <section aria-labelledby="why-heading" data-lift>
        <h2 id="why-heading">Why it is used</h2>
        <p>
          To scan the page you ask for and show you the report, and to keep the scanner working for everyone: the limits
          and the bot check stop it being flooded or running up a bill. The law calls this a legitimate interest.
          Nothing is used for marketing, profiling or training anything.
        </p>
      </section>

      <section aria-labelledby="rights-heading" data-lift>
        <h2 id="rights-heading">Your rights</h2>
        <p>
          You can ask for a copy of the information {SITE_NAME} holds about you, ask for it to be corrected or deleted,
          or object to its use. Email <Email /> and you&rsquo;ll get an answer within a month. Because {SITE_NAME}{" "}
          doesn&rsquo;t know who you are, it helps to include the report&rsquo;s link, or the page you scanned and when.
        </p>
        <p>
          If you&rsquo;re unhappy with the answer, you can complain to the{" "}
          <a href="https://ico.org.uk/make-a-complaint/">Information Commissioner&rsquo;s Office</a>, the UK&rsquo;s
          data protection regulator.
        </p>
        <p>If this page changes, the date at the top changes with it.</p>
        <p>
          <SiteLink href="/" className="target-link">
            Back to {SITE_NAME}
          </SiteLink>
        </p>
      </section>
    </article>
  );
}
