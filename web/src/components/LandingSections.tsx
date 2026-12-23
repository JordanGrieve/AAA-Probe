// The landing page's sections below the hero and the contrast slider (ContrastDemo): what a report
// tells you (three rows, each with a real result from the example report), how far a scan reaches
// (every WCAG criterion, drawn), the prompt for a coding agent, questions, and a closing band.
// Every number and sample comes from the bundled example report, so nothing here is made up.
// Wording as HANDOFF §10: no verdict, no grade, no fear.
import type { ReactNode } from "react";
import { agentPrompt, agentPromptFileName } from "@/lib/agent-prompt";
import { coverageByStatus, coverageSummary, criteriaHeading } from "@/lib/coverage";
import { shotFor } from "@/lib/crop";
import { countsFor } from "@/lib/derive";
import { findingAnchor } from "@/lib/finding-key";
import { REPORT_KEPT_DAYS } from "@/lib/privacy";
import { OVERLAYS_PATH } from "@/lib/site";
import type { ContrastFinding, HumanReview, Report } from "@/lib/report";
import { SCAN_NOTICE, formatRatio, formatRequired, levelsWords, notTestedReason, pluralWord } from "@/lib/words";
import { Accordion, type AccordionItem } from "./Accordion";
import { quoted } from "./Bits";
import { CoverageTiles } from "./CoverageTiles";
import { Crop } from "./Crop";
import { Swatch } from "./Swatch";
import { SCANS_AN_HOUR } from "@/lib/scan-limits";
import { ButtonLink } from "./ui/Button";
import { Pause } from "./ui/Pause";
import { SiteLink } from "./ui/SiteLink";

export interface Example {
  report: Report;
  /** The example's own page, such as /example/audit/. */
  href: string;
  /** Its screenshot, for the crop. */
  imageUrl: string;
}

/**
 * The failure the first row shows: the contrast failure with both an AA and an AAA fix whose
 * background isn't plain white, so the samples show more than grey on white; else any with both.
 */
function fixExample(report: Report): ContrastFinding | null {
  const fixable = report.failed.filter(
    (f) => f.fixes.some((x) => x.level === "AA") && f.fixes.some((x) => x.level === "AAA"),
  );
  return fixable.find((f) => f.ground !== "#ffffff") ?? fixable[0] ?? null;
}

/** The item the second row shows: text on a background that changes too much to measure. */
function reviewExample(report: Report): HumanReview | null {
  return report.needsHuman.find((f) => f.reason === "non-uniform-ground") ?? report.needsHuman[0] ?? null;
}

export function ResultsSection({ example }: { example: Example }) {
  const { report, href } = example;
  const counts = countsFor(report);
  const failed = fixExample(report);
  const review = reviewExample(report);
  const skipped = report.notTested[0];
  const shot = review === null ? null : shotFor(review, report, example.imageUrl, null);
  return (
    <section className="band" id="how-it-works" aria-labelledby="results-heading">
      <div className="container">
        <h2 id="results-heading" data-lift>
          What a report tells you, and what it leaves to you
        </h2>
        <p className="band-lead" data-lift>
          Three lists, given the same room. These are from the example report on a demo page.
        </p>
        <ul className="result-rows">
          <ResultRow count={counts.failed.total} title="Failed">
            {failed !== null && (
              <>
                <p className="result-lead">
                  <strong>
                    {quoted(failed.text)} is {formatRatio(failed.ratio)}.
                  </strong>{" "}
                  It needs {formatRequired(failed.requiredAa)} for AA and {formatRequired(failed.requiredAaa)} for AAA.
                  Each fix was tried in the page and measured again.
                </p>
                <ul className="result-swatches" data-testid="fix-visual">
                  <li>
                    <Swatch
                      ink={failed.ink}
                      ground={failed.ground}
                      title="Now"
                      ratio={formatRatio(failed.ratio)}
                      text={failed.text}
                    />
                  </li>
                  {failed.fixes.map((fix) => (
                    <li key={fix.level}>
                      <Swatch
                        ink={fix.colour}
                        ground={failed.ground}
                        title={`${fix.level} fix`}
                        ratio={formatRatio(fix.measuredRatio)}
                        text={failed.text}
                      />
                    </li>
                  ))}
                </ul>
                <p className="result-link">
                  <SiteLink className="target-link" href={`${href}#${findingAnchor(failed)}`}>
                    See this finding in the example report
                  </SiteLink>
                </p>
              </>
            )}
          </ResultRow>
          <ResultRow count={counts.needsHuman.total} title="Needs a human">
            {review !== null && shot !== null && (
              <>
                <p className="result-lead">
                  <strong>
                    {quoted(review.text)} is anywhere from {formatRatio(review.worstRatio)} to{" "}
                    {formatRatio(review.bestRatio)}.
                  </strong>{" "}
                  The background changes under the text, so one number would mislead you.
                </p>
                <Crop
                  box={review.box}
                  evidence={shot.evidence}
                  imageUrl={shot.imageUrl}
                  subject={`the text ${quoted(review.text)}`}
                />
              </>
            )}
          </ResultRow>
          <ResultRow count={counts.notTested.total} title="Not tested">
            {skipped !== undefined && (
              <p className="result-lead">
                <strong>{quoted(skipped.text)} wasn&rsquo;t measured.</strong>{" "}
                {notTestedReason(skipped.reason).split(". ")[0]}. It is listed with the reason, so a gap never looks
                like good news.
              </p>
            )}
          </ResultRow>
        </ul>
        <p>
          <ButtonLink size="large" className="wide-on-phone" href={href}>
            Open the example report
          </ButtonLink>
        </p>
      </div>
    </section>
  );
}

/** One of the three results: its count, drawn large, its name, and a real one from the example. */
function ResultRow({ count, title, children }: { count: number; title: string; children: ReactNode }) {
  return (
    <li className="split result-row" data-lift>
      <h3 className="result-name">
        <span className="result-count">
          {count}
          <Pause />
        </span>
        {title}
      </h3>
      <div>{children}</div>
    </li>
  );
}

export function LimitsSection({ report }: { report: Report }) {
  const coverage = report.coverage;
  const summary = coverageSummary(coverage);
  return (
    <section className="band band-soft" aria-labelledby="limits-heading">
      <div className="container">
        <h2 id="limits-heading" data-lift>
          {criteriaHeading(summary)}
        </h2>
        <p className="band-lead" data-lift>
          <strong>{SCAN_NOTICE}</strong> Here is every WCAG 2.2 criterion at {levelsWords(coverage.levels)}, and how far
          a scan gets with it.
        </p>
        {coverageByStatus(coverage).map(({ status, title, note, criteria }) => (
          <div key={status} className="split coverage-group" data-status={status}>
            <div>
              <h3 className="coverage-group-name">
                {title}: {criteria.length}
              </h3>
              <p>{note}</p>
            </div>
            <CoverageTiles status={status} criteria={criteria} label={title} />
          </div>
        ))}
        {summary.obsolete.length > 0 && (
          <p className="coverage-obsolete">
            {summary.obsolete.join(" and ")} {pluralWord(summary.obsolete.length, "is", "are")} obsolete, so{" "}
            {pluralWord(summary.obsolete.length, "it is", "they are")} left out.
          </p>
        )}
      </div>
    </section>
  );
}

/** How many lines of the prompt the section shows: its heading, the counts and the first steps. */
const PROMPT_LINES = 13;

export function AgentSection({ example }: { example: Example }) {
  // The prompt itself, its first lines: the page's address is left out, being the example's own file.
  const lines = agentPrompt(example.report)
    .split("\n")
    .filter((line) => !line.startsWith("- **Page:**"))
    .slice(0, PROMPT_LINES);
  return (
    <section className="band" aria-labelledby="agent-heading">
      <div className="container agent-section">
        <div data-lift>
          <h2 id="agent-heading">Hand the fixes to your coding agent</h2>
          <p className="band-lead">
            Each report also comes as a Markdown prompt for tools such as Claude Code or Cursor. It names each element,
            what was measured and the fix that worked, and tells the agent to leave the judgement calls to you.
          </p>
          <p>
            <SiteLink className="target-link" href={example.href}>
              See the whole prompt in the example report
            </SiteLink>
          </p>
        </div>
        <figure className="prompt-file" data-lift>
          <figcaption className="prompt-file-name">{agentPromptFileName(example.report)}</figcaption>
          <pre className="prompt-file-text">{lines.join("\n").trimEnd()}</pre>
        </figure>
      </div>
    </section>
  );
}

export function FaqSection({ report }: { report: Report }) {
  const summary = coverageSummary(report.coverage);
  const questions: { q: string; a: ReactNode }[] = [
    {
      q: "Does a clean scan mean there is nothing left to fix?",
      a: (
        <>
          No. It means nothing WCAG Checker measured failed. {summary.needPerson} of the {summary.total} WCAG 2.2
          criteria need a person, and every report lists each one with what to look at.
        </>
      ),
    },
    {
      q: "What does a scan check?",
      a: (
        <>
          The contrast of every piece of text, measured from the pixels the browser draws, with each fix tried in the
          page. Then the page itself: axe-core&rsquo;s rules, the order Tab takes and whether focus can be seen, whether
          anything is cut off on a narrow screen, the headings and landmarks, and alt text that may not say what its
          picture shows.
        </>
      ),
    },
    {
      q: "What does a person still need to check?",
      a: (
        <>
          Things only judgement can settle: whether text alternatives say what an image means, whether headings and
          labels describe what they introduce, whether the reading and focus order make sense, and whether the page
          works with a keyboard and a screen reader. The report&rsquo;s coverage list says what to look at for each
          criterion.
        </>
      ),
    },
    {
      q: "Is the page I scan stored?",
      a: (
        <>
          The report and a screenshot of the page are kept for {REPORT_KEPT_DAYS} days, so the report&rsquo;s link keeps
          working until then, and anyone with the link can open it: scan only public pages. After {REPORT_KEPT_DAYS}{" "}
          days both are deleted. Nothing about you is kept with it. Your IP address is counted for a day or two to limit
          how many scans one address can start, then deleted.
        </>
      ),
    },
    {
      q: "Is it free?",
      a: (
        <>
          Yes, with no sign-up. Each address can start {SCANS_AN_HOUR} scans an hour, so the scanner stays available for
          everyone.
        </>
      ),
    },
    {
      q: "Will an accessibility overlay or widget fix these for me?",
      a: (
        <>
          No. An overlay changes what one browser shows, not the code screen readers and keyboards rely on.{" "}
          <SiteLink href={OVERLAYS_PATH}>Why we don&rsquo;t recommend overlays</SiteLink>, with the evidence and how to
          move away from one.
        </>
      ),
    },
    {
      q: "Why is a finding in Needs a human?",
      a: (
        <>
          Because automation couldn&rsquo;t decide it: for example, text over an image or a gradient whose background
          changes too much to measure, or an axe-core rule that needs a person to judge. Each one says why.
        </>
      ),
    },
  ];
  const items: AccordionItem[] = questions.map(({ q, a }) => ({ key: q, title: q, body: <p>{a}</p> }));
  return (
    <section className="band band-last" aria-labelledby="faq-heading">
      <div className="container split">
        <h2 id="faq-heading" data-lift>
          Before you scan
        </h2>
        <Accordion items={items} />
      </div>
    </section>
  );
}

export function FinalBand({ api, exampleHref }: { api: string | null; exampleHref: string }) {
  return (
    <section className="band band-deep band-call" aria-labelledby="final-heading">
      <div className="container">
        <h2 id="final-heading">See what a scan measures on your page</h2>
        <ButtonLink size="large" className="wide-on-phone" href={api === null ? exampleHref : "#scan-url"}>
          {api === null ? "See an example report" : "Scan a page"}
        </ButtonLink>
      </div>
    </section>
  );
}
