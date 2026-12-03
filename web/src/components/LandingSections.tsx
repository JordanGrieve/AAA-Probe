// The landing page's sections below the hero: what Probe measures (three rows, each beside a
// real picture from the example report), what it can't tell you (one bar of every criterion,
// with the counts), the ways to use it, questions, and a closing scan box. Every number and
// sample comes from the bundled example report, so nothing here is made up. Wording as
// HANDOFF §10: no verdict, no grade, no fear.
import Link from "next/link";
import { coverageBars, measuredBars } from "@/lib/charts";
import { coverageSummary } from "@/lib/coverage";
import { findingAnchor } from "@/lib/finding-key";
import { OVERLAYS_PATH } from "@/lib/site";
import type { ContrastFinding, Report } from "@/lib/report";
import { formatRatio, levelsWords } from "@/lib/words";
import { ColourValue } from "./Bits";
import { Crop } from "./Crop";
import { FaqList, type Question } from "./FaqList";
import { Donut } from "./Dashboard";
import { ScanBox } from "./ScanBox";
import { Swatch } from "./Swatch";
import { StackedBar } from "./ui/Bar";
import { ButtonLink } from "./ui/Button";
import { Card } from "./ui/Card";
import { SiteLink } from "./ui/SiteLink";

export interface Example {
  report: Report;
  /** The example's own page, such as /example/audit/. */
  href: string;
  /** Its screenshot, for the crop. */
  imageUrl: string;
}

function contrastFailures(report: Report): ContrastFinding[] {
  return report.failed.filter((f): f is ContrastFinding => f.probe === "contrast");
}

/**
 * The finding the "measured from pixels" row shows: the contrast failure with the narrowest box
 * on the screenshot, so its crop is drawn large enough to read.
 */
export function measuredExample(report: Report): ContrastFinding | null {
  return contrastFailures(report)
    .filter(hasBox)
    .reduce<Boxed | null>((best, f) => (best === null || f.box.width < best.box.width ? f : best), null);
}

/** A contrast finding with its place on the screenshot. */
type Boxed = ContrastFinding & { box: NonNullable<ContrastFinding["box"]> };

function hasBox(f: ContrastFinding): f is Boxed {
  return f.box !== null && f.box !== undefined;
}

/** The finding the "every fix checked" row shows: the first contrast failure with an AA and an AAA fix. */
export function fixExample(report: Report): ContrastFinding | null {
  return (
    contrastFailures(report).find(
      (f) => f.fixes.some((x) => x.level === "AA") && f.fixes.some((x) => x.level === "AAA"),
    ) ?? null
  );
}

export function MeasuresSection({ example }: { example: Example }) {
  const { report, href } = example;
  const measured = measuredExample(report);
  const fixed = fixExample(report);
  return (
    <section className="band" id="how-it-works" aria-labelledby="measures-heading">
      <div className="container">
        <div className="section-head" data-lift>
          <p className="eyebrow">How it works</p>
          <h2 id="measures-heading">What WCAG Checker measures</h2>
          <p className="section-lead">
            Three results of equal weight: what failed, what a person must judge, and what wasn&rsquo;t tested and why.
          </p>
        </div>
        <ol className="measure-rows">
          <li className="measure-row" data-lift>
            <div className="measure-text">
              <span className="measure-num" aria-hidden="true">
                1
              </span>
              <h3>Colours measured from pixels</h3>
              <p>
                WCAG Checker reads the colours the browser draws, after the page settles, not the ones in the CSS. Text
                on a gradient or an image is measured as it looks; where the background changes too much to decide, the
                text goes to a person.
              </p>
              {measured !== null && (
                <SiteLink className="target-link more-link" href={`${href}#${findingAnchor(measured)}`}>
                  See this finding in the example report
                </SiteLink>
              )}
            </div>
            {measured !== null && (
              <figure className="measure-visual" data-testid="measured-visual">
                <Crop
                  box={measured.box ?? null}
                  evidence={report.evidence}
                  imageUrl={example.imageUrl}
                  subject={`the text “${measured.text}”`}
                />
                <dl className="measure-facts">
                  <div>
                    <dt>Text</dt>
                    <dd>
                      <ColourValue colour={measured.ink} />
                    </dd>
                  </div>
                  <div>
                    <dt>Behind it</dt>
                    <dd>
                      <ColourValue colour={measured.ground} />, the worst pixel behind the text
                    </dd>
                  </div>
                  <div>
                    <dt>Contrast</dt>
                    <dd>
                      <strong>{formatRatio(measured.ratio)}</strong>, below {measured.requiredAa}:1 for AA and{" "}
                      {measured.requiredAaa}:1 for AAA
                    </dd>
                  </div>
                </dl>
              </figure>
            )}
          </li>

          <li className="measure-row" data-lift>
            <div className="measure-text">
              <span className="measure-num" aria-hidden="true">
                2
              </span>
              <h3>Every fix checked in the page</h3>
              <p>
                A suggested colour is put into the page and measured again before WCAG Checker shows it. A fix that
                doesn&rsquo;t reach the level is left out, and the report says why. Failures that one change would clear
                are grouped together.
              </p>
              {fixed !== null && (
                <SiteLink className="target-link more-link" href={`${href}#${findingAnchor(fixed)}`}>
                  See these fixes in the example report
                </SiteLink>
              )}
            </div>
            {fixed !== null && (
              <div className="measure-visual" data-testid="fix-visual">
                <ol className="measure-swatches">
                  <li>
                    <Swatch
                      ink={fixed.ink}
                      ground={fixed.ground}
                      title="Now"
                      ratio={formatRatio(fixed.ratio)}
                      text={fixed.text}
                      size="tile"
                    />
                  </li>
                  {fixed.fixes.map((fix) => (
                    <li key={fix.level}>
                      <Swatch
                        ink={fix.colour}
                        ground={fixed.ground}
                        title={`${fix.level} fix`}
                        ratio={formatRatio(fix.measuredRatio)}
                        text={fixed.text}
                        size="tile"
                      />
                    </li>
                  ))}
                </ol>
                <p className="measure-verified">Each fix measured again in the page with the colour applied</p>
              </div>
            )}
          </li>

          <li className="measure-row" data-lift>
            <div className="measure-text">
              <span className="measure-num" aria-hidden="true">
                3
              </span>
              <h3>Three results of equal weight</h3>
              <p>
                Failed, Needs a human and Not tested. What automation couldn&rsquo;t decide, and what it skipped and
                why, are listed as fully as what failed.
              </p>
              <Link className="target-link more-link" href={href}>
                Open the example report
              </Link>
            </div>
            <div className="measure-visual" data-testid="results-visual">
              <Donut bars={measuredBars(report)} />
              <p className="chart-note">Counts, not a grade.</p>
            </div>
          </li>
        </ol>
        <p className="also-axe" data-lift>
          <strong>Plus axe-core.</strong> WCAG Checker also runs axe-core, the open-source rules engine, for things such
          as missing image text and buttons with no name. Each finding links to the rule it comes from.
        </p>
      </div>
    </section>
  );
}

export function LimitsSection({ report }: { report: Report }) {
  const coverage = report.coverage;
  const summary = coverageSummary(coverage);
  const [checked, partly, notChecked] = coverageBars(coverage).bars.map((b) => b.value) as [number, number, number];
  return (
    <section className="band band-white" aria-labelledby="limits-heading">
      <div className="container limits">
        <div data-lift>
          <p className="eyebrow">Honest about its reach</p>
          <h2 id="limits-heading">What it can&rsquo;t tell you</h2>
          <p className="limits-statement">
            {"An automated scan can't show a page is accessible. It shows what was measured."}
          </p>
          <p className="section-lead">
            Most of WCAG needs a person: whether a text alternative is accurate, whether a heading describes its
            section, whether the order makes sense. Every report lists all {summary.total} criteria, with what a person
            still needs to look at.
          </p>
        </div>
        <div className="limits-visual" data-lift>
          <p className="limits-title">
            WCAG 2.2 at {levelsWords(coverage.levels)}: {summary.total} criteria
          </p>
          {summary.obsolete.length > 0 && (
            <p className="limits-sub">{summary.obsolete.join(" and ")} is obsolete, so it is left out.</p>
          )}
          {/* A picture of the counts below it: they carry the numbers. */}
          <StackedBar
            size="large"
            total={summary.total}
            segments={[
              { key: "checked", value: checked, fill: "coverage-seg-checked" },
              { key: "partly-checked", value: partly, fill: "coverage-seg-partly" },
              { key: "not-checked", value: notChecked, fill: "coverage-seg-not" },
            ]}
          />
          <p className="coverage-scale" aria-hidden="true">
            <span>Reached by automation: {summary.looked}</span>
            <span>Only a person: {summary.needPerson}</span>
          </p>
          <ul className="coverage-numbers">
            <li className="coverage-stat">
              <span className="bar-value">{checked}</span>
              <span className="coverage-stat-name">
                <span className="coverage-key coverage-seg-checked" aria-hidden="true" />
                Checked
              </span>
              <span className="coverage-stat-note">by automation, with a person checking what the note says</span>
            </li>
            <li className="coverage-stat">
              <span className="bar-value">{partly}</span>
              <span className="coverage-stat-name">
                <span className="coverage-key coverage-seg-partly" aria-hidden="true" />
                Partly checked
              </span>
              <span className="coverage-stat-note">automation finds some problems; a person still tests them</span>
            </li>
            <li className="coverage-stat coverage-stat-main">
              <span className="bar-value">{notChecked}</span>
              <span className="coverage-stat-name">
                <span className="coverage-key coverage-seg-not" aria-hidden="true" />
                Not checked
              </span>
              <span className="coverage-stat-note">only a person can test these</span>
            </li>
          </ul>
        </div>
      </div>
    </section>
  );
}

export function WaysSection({ api, exampleHref }: { api: string | null; exampleHref: string }) {
  return (
    <section className="band" aria-labelledby="use-heading">
      <div className="container">
        <div className="section-head" data-lift>
          <p className="eyebrow">Get started</p>
          <h2 id="use-heading">Ways to use it</h2>
          <p className="section-lead">Read the report here, or hand it to your coding agent.</p>
        </div>
        <ul className="ways">
          <Card as="li" className="way" data-lift>
            <span className="way-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                <circle cx="11" cy="11" r="7" />
                <path d="m20 20-4-4" />
              </svg>
            </span>
            <h3>Scan a page here</h3>
            {api === null ? (
              <p>
                The hosted scan is coming. Until then, <Link href={exampleHref}>the example report</Link> shows what you
                get.
              </p>
            ) : (
              <p>Paste an address, and the report opens here in about 30 seconds. Free, with no sign-up.</p>
            )}
            <p className="way-useful">
              <strong>Useful for</strong> a quick look at one public page.
            </p>
            {api === null ? (
              <ButtonLink className="way-button" href={exampleHref}>
                See an example report
              </ButtonLink>
            ) : (
              <ButtonLink variant="primary" className="way-button" href="#scan-url">
                Scan a page
              </ButtonLink>
            )}
          </Card>
          <Card as="li" className="way" data-lift>
            <span className="way-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
                <path d="M6 3h8l4 4v14H6z" />
                <path d="M14 3v4h4M9 12h6M9 16h6" />
              </svg>
            </span>
            <h3>Give it to your agent</h3>
            <p>
              Every report ends with its problems as a Markdown prompt for a coding agent such as Claude Code or Cursor:
              each element, what was measured and the fixes checked in the page. Download the <code>.md</code> file or
              copy it.
            </p>
            <p className="way-useful">
              <strong>Useful for</strong> fixing what failed in your own code, with what needs a human left to you.
            </p>
            <ButtonLink className="way-button" href={exampleHref}>
              See it in the example report
            </ButtonLink>
          </Card>
        </ul>
      </div>
    </section>
  );
}

export function FaqSection({ report }: { report: Report }) {
  const summary = coverageSummary(report.coverage);
  const questions: Question[] = [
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
      q: "What does a person still need to check?",
      a: (
        <>
          Things only judgement can settle: whether text alternatives say what an image means, whether headings and
          labels describe what they introduce, whether the reading and focus order make sense, and whether the page
          works with a keyboard and a screen reader. The report&rsquo;s coverage table says what to look at for each
          criterion.
        </>
      ),
    },
    {
      q: "Is the page I scan stored?",
      a: (
        <>
          The report and a screenshot of the page are kept for 30 days, so the report&rsquo;s link keeps working until
          then, and anyone with the link can open it: scan only public pages. After 30 days both are deleted. Nothing
          about you is kept with it. Your IP address is counted for a day or two to limit how many scans one address can
          start, then deleted.
        </>
      ),
    },
    {
      q: "Is it free?",
      a: (
        <>
          Yes, with no sign-up. Each address can start 10 scans every 10 minutes, so the scanner stays available for
          everyone.
        </>
      ),
    },
    {
      q: "Will an accessibility overlay or widget fix these for me?",
      a: (
        <>
          No. An overlay changes what one browser shows, not the code screen readers and keyboards rely on.{" "}
          <Link href={OVERLAYS_PATH}>Why we don&rsquo;t recommend overlays</Link>, with the evidence and how to move
          away from one.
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
  return (
    <section className="band band-white" aria-labelledby="faq-heading">
      <div className="container faq">
        <div data-lift>
          <p className="eyebrow">Questions</p>
          <h2 id="faq-heading">Before you scan</h2>
          <p className="section-lead">Straight answers about what WCAG Checker does and doesn&rsquo;t do.</p>
        </div>
        <FaqList questions={questions} />
      </div>
    </section>
  );
}

export function FinalBand({ api }: { api: string | null }) {
  return (
    <section className="band final-band-wrap" aria-labelledby="final-heading">
      <div className="container">
        <div className="final-band" data-lift>
          <div>
            <h2 id="final-heading">See what a scan measures on your page</h2>
            <p>Every fix checked in the page. Everything a person must judge, listed.</p>
          </div>
          <ScanBox api={api} id="scan-again" name="Scan your page" />
        </div>
      </div>
    </section>
  );
}
