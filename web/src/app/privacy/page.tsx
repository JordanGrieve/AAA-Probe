import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/Button";
import {
  LIMIT_COUNTS_KEPT_DAYS,
  LOGS_KEPT_DAYS,
  PRIVACY_CONTACT,
  PRIVACY_UPDATED_TEXT,
  REPORT_KEPT_DAYS,
  RUN_BY,
} from "@/lib/privacy";
import { PRIVACY_PATH, SITE_NAME, pageMetadata } from "@/lib/site";

export const metadata: Metadata = pageMetadata({
  path: PRIVACY_PATH,
  title: `Privacy: what ${SITE_NAME} keeps, and for how long`,
  absoluteTitle: true,
  description: `Who runs ${SITE_NAME}, what a scan keeps and for how long, who else handles it, and how to ask for your information or have it deleted.`,
});

/** One thing kept, and for how many days (0: never asked for, so never kept). */
interface Kept {
  what: string;
  note: string;
  days: number;
}

const KEPT: Kept[] = [
  {
    what: "Your name and email",
    note: "Never asked for. There’s no account, no sign-in and no newsletter.",
    days: 0,
  },
  {
    what: "Your IP address, for the scan limits",
    note: "Counted so one person can’t use up everyone’s scans. Not stored with the report.",
    days: LIMIT_COUNTS_KEPT_DAYS,
  },
  {
    what: "The report and its screenshots",
    note: "Deleted after that. Anyone with the link can open it until then.",
    days: REPORT_KEPT_DAYS,
  },
  {
    what: "The scanner’s logs",
    note: "Each page scanned and, if a request fails with an error, the IP address it came from.",
    days: LOGS_KEPT_DAYS,
  },
];

const LONGEST = Math.max(...KEPT.map(({ days }) => days));

interface Row {
  title: string;
  detail: ReactNode;
  link?: { href: string; words: string };
}

const SCANNING: Row[] = [
  {
    title: "The address you type",
    detail:
      "It goes to the scanner, which opens the page as a browser would, without signing in, then measures it and takes screenshots. Anything the page shows to anyone is in them, so scan only public pages.",
  },
  {
    title: "The report",
    detail: (
      <>
        It holds the page&rsquo;s address, what was found and the screenshots. It doesn&rsquo;t say who asked for it. To
        have one deleted sooner, email its link to <Email />.
      </>
    ),
  },
  {
    title: "Your IP address",
    detail:
      "Or, for IPv6, the network it is part of. It’s counted against the limits on scans an hour and a day, from each address and each network.",
  },
  {
    title: "What we don’t do",
    detail: `${SITE_NAME} runs no analytics and no advertising, and sets no cookies of its own. Nothing is sold, or used for marketing, profiling or training anything.`,
  },
];

/** Everyone else who handles information for the site, and their own privacy notices. */
const PROCESSORS: Row[] = [
  {
    title: "Vercel",
    detail:
      "Hosts this website. It sees your IP address and browser to serve the pages and keep out automated traffic, and may show a short check to a browser it isn’t sure of.",
    link: { href: "https://vercel.com/legal/privacy-notice", words: "Vercel’s privacy notice" },
  },
  {
    title: "Google Cloud",
    detail: "Runs the scanner, in London, and keeps its logs.",
    link: { href: "https://cloud.google.com/terms/cloud-privacy-notice", words: "Google Cloud’s privacy notice" },
  },
  {
    title: "Neon, part of Databricks",
    detail: "Hosts the scanner’s database, in London, with the reports and the limits’ counts.",
    link: {
      href: "https://www.databricks.com/legal/privacynotice",
      words: "Databricks’ privacy notice, which covers Neon",
    },
  },
  {
    title: "Cloudflare Turnstile",
    detail:
      "Checks that a person, not a script, is starting a scan. It sees your IP address and some details of your browser.",
    link: {
      href: "https://www.cloudflare.com/turnstile-privacy-policy/",
      words: "Cloudflare’s privacy notice for Turnstile",
    },
  },
];

const RIGHTS: Row[] = [
  {
    title: "What you can ask for",
    detail:
      "A copy of the information held about you, to have it corrected or deleted, or to object to its use. You’ll get an answer within a month.",
  },
  {
    title: "Who is responsible",
    detail: `${SITE_NAME} is run by ${RUN_BY}, in the United Kingdom, who is responsible for the personal information this page describes (its “controller”, in data protection law).`,
  },
  {
    title: "Why it’s used",
    detail:
      "To show you the report you ask for, and to keep the scanner working for everyone: the limits and the bot check stop it being flooded or running up a bill. The law calls this a legitimate interest.",
  },
  {
    title: "If you’re unhappy with the answer",
    detail: "You can complain to the UK’s data protection regulator.",
    link: {
      href: "https://ico.org.uk/make-a-complaint/",
      words: "Complain to the Information Commissioner’s Office",
    },
  },
];

function Email() {
  return <a href={`mailto:${PRIVACY_CONTACT}`}>{PRIVACY_CONTACT}</a>;
}

// Wording as HANDOFF §10, as everywhere: plain, no verdicts. Each fact is in lib/privacy.ts, and
// its numbers are checked against the scanner's settings (tests/unit/privacy.test.ts).
export default function Privacy() {
  return (
    <article aria-labelledby="privacy-heading">
      <header className="hero">
        <div className="container">
          <h1 id="privacy-heading" className="hero-heading" data-lift>
            Privacy: your scan is kept for {REPORT_KEPT_DAYS} days, then deleted
          </h1>
          <p className="band-lead" data-lift>
            What {SITE_NAME} keeps when you use it, for how long, who else handles it, and how to ask for it or have it
            deleted.
          </p>
          <p className="article-meta" data-lift>
            Last updated {PRIVACY_UPDATED_TEXT}.
          </p>
        </div>
      </header>

      <section className="band band-deep" aria-labelledby="kept-heading">
        <div className="container">
          <h2 id="kept-heading" className="demo-heading">
            How long each thing is kept
          </h2>
          <ul className="kept">
            {KEPT.map(({ what, note, days }) => (
              <li key={what} className="kept-row">
                <div>
                  <h3>{what}</h3>
                  <p>{note}</p>
                </div>
                {/* A picture of the number beside it. */}
                <span className="kept-track" aria-hidden="true">
                  {days > 0 && <span className="kept-fill" style={{ width: `${(days / LONGEST) * 100}%` }} />}
                </span>
                <p className="kept-days">{days === 0 ? "Never" : `${days} days`}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="band" aria-labelledby="scan-heading">
        <div className="container split">
          <h2 id="scan-heading" data-lift>
            When you scan a page
          </h2>
          <Rows rows={SCANNING} />
        </div>
      </section>

      <section className="band band-soft" aria-labelledby="others-heading">
        <div className="container split">
          <div data-lift>
            <h2 id="others-heading">Who else handles it</h2>
            <p className="band-lead">
              These companies only provide their service, under their own data protection terms. Vercel and Cloudflare
              serve visitors from all over the world, so your request may be handled outside the UK, under the
              safeguards in those terms. Nothing is shared with anyone else.
            </p>
          </div>
          <Rows rows={PROCESSORS} />
        </div>
      </section>

      <section className="band" aria-labelledby="rights-heading">
        <div className="container split">
          <h2 id="rights-heading" data-lift>
            Your rights
          </h2>
          <div>
            <Rows rows={RIGHTS} />
            <p className="article-meta">If this page changes, the date at the top changes with it.</p>
          </div>
        </div>
      </section>

      <section className="band band-deep band-call" aria-labelledby="ask-heading">
        <div className="container">
          <div>
            <h2 id="ask-heading">Ask for your information, or have it deleted</h2>
            <p className="band-lead">
              {SITE_NAME} doesn&rsquo;t know who you are, so include the report&rsquo;s link, or the page you scanned
              and when.
            </p>
          </div>
          <ButtonLink size="large" className="wide-on-phone" href={`mailto:${PRIVACY_CONTACT}`}>
            Email {PRIVACY_CONTACT}
          </ButtonLink>
        </div>
      </section>
    </article>
  );
}

function Rows({ rows }: { rows: readonly Row[] }) {
  return (
    <ul className="ruled">
      {rows.map(({ title, detail, link }) => (
        <li key={title}>
          <h3>{title}</h3>
          <p>{detail}</p>
          {link !== undefined && (
            <a href={link.href} className="target-link">
              {link.words}
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
