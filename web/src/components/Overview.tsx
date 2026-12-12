// The report's overview tab: a heading that says what was found, the three counts as rows, the
// fixes that clear the most, where the problems are by WCAG principle and level, and how the
// page was scanned. Counts only, never a verdict, a grade or a percentage (HANDOFF §10). The
// numbers come from lib/charts.ts.
import type { ReactNode } from "react";
import { coverageSummary } from "@/lib/coverage";
import { measuredBars, problemGrid, topFixes, type ProblemRow, type TopFixes } from "@/lib/charts";
import { countsFor, type Counts } from "@/lib/derive";
import { criteriaLine, overviewHeadline, problemsLead } from "@/lib/overview";
import type { Report } from "@/lib/report";
import { NO_PROBLEMS, limitationText, plural, pluralWord } from "@/lib/words";
import { FixSamples } from "./FixSamples";
import { Bar } from "./ui/Bar";
import { Button } from "./ui/Button";
import { Pause } from "./ui/Pause";
import { LevelTag } from "./ui/Tag";

export function Overview({ report }: { report: Report }) {
  const counts = countsFor(report);
  return (
    <>
      <h2 id="overview-heading" className="view-heading" tabIndex={-1}>
        {overviewHeadline({ failed: counts.failed.total, needsHuman: counts.needsHuman.total })}
      </h2>
      <p className="band-lead">Counts of what this scan measured. They are not a grade.</p>
      <CountRows report={report} counts={counts} />
      <p className="overview-criteria" data-testid="overview-criteria">
        {criteriaLine(coverageSummary(report.coverage))}
      </p>
      <TopFixesSection report={report} failed={counts.failed.total} />
      <ProblemsSection report={report} counts={counts} />
      <Conditions report={report} />
    </>
  );
}

const COUNT_NOTES: Record<string, string> = {
  failed: "Below the level required",
  "needs-human": "Automation couldn’t decide",
  "not-tested": "Skipped, each with a reason",
};

/** The most findings drawn as a square each; past it, a bar against the largest count. */
const MOST_SQUARES = 20;

/**
 * The three results, a row each: the count, its name and a square for every one. The squares are
 * a picture of the number beside them.
 */
function CountRows({ report, counts }: { report: Report; counts: Counts }) {
  const bars = measuredBars(report);
  const largest = Math.max(...bars.map((bar) => bar.value));
  return (
    <>
      <ul className="count-rows" aria-label="Counts">
        {bars.map((bar) => (
          <li key={bar.key} className="split count-row" data-key={bar.key}>
            <p className="count-name">
              <span className="count-value">{bar.value}</span>
              <Pause />
              <span>
                <span className="count-label">{bar.label}</span>
                <Pause />
                <span className="count-note">{COUNT_NOTES[bar.key]}</span>
              </span>
            </p>
            {largest > MOST_SQUARES ? (
              <Bar value={bar.value} largest={largest} />
            ) : (
              <span className="count-squares" aria-hidden="true">
                {Array.from({ length: bar.value }, (_, index) => (
                  <span key={index} className="count-square" />
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      <MeasuredDetail counts={counts} />
    </>
  );
}

// What each result is made of: text the contrast check measured, elements axe-core checked, and
// what the keyboard walk and voice control check found. A pop-over that opens over the page
// rather than pushing it down (December 2026): the browser's own popover, so it works without
// JavaScript, closes on Escape or a tap outside, and gives focus back to its button. Printed
// open (globals.css).
const MEASURED_ID = "measured-detail";

function MeasuredDetail({ counts }: { counts: Counts }) {
  return (
    <div className="measured-more">
      <Button className="disclosure measured-toggle" popoverTarget={MEASURED_ID}>
        What each count is made of
      </Button>
      <div id={MEASURED_ID} popover="auto" className="measured-popover">
        <ul className="measured-detail chart-note">
          <li>
            <strong>Failed:</strong> {plural(counts.failed.contrast, "piece of text", "pieces of text")} below the
            contrast required, {plural(counts.failed.axe, "element", "elements")} failing an axe-core rule,{" "}
            {plural(counts.failed.interaction, "element", "elements")} failing a keyboard or voice control check, and{" "}
            {plural(counts.failed.reflow, "element", "elements")} running past the edge with the page 320 pixels wide.
          </li>
          <li>
            <strong>Needs a human:</strong> {plural(counts.needsHuman.contrast, "piece of text", "pieces of text")}{" "}
            whose contrast a person must judge, {plural(counts.needsHuman.axe, "element", "elements")} axe-core
            couldn&rsquo;t decide, {plural(counts.needsHuman.interaction, "element", "elements")} the keyboard and voice
            control checks leave to a person, {plural(counts.needsHuman.reflow, "element", "elements")} the reflow check
            leaves to a person, {plural(counts.needsHuman.structure, "item", "items")} in the page&rsquo;s headings and
            landmarks for a person to check, and {plural(counts.needsHuman.alt, "picture", "pictures")} whose alt text a
            person should look at.
          </li>
          <li>
            <strong>Not tested:</strong> {plural(counts.notTested.contrast, "piece of text", "pieces of text")} the
            contrast check skipped, each with a reason.
          </li>
        </ul>
        {counts.axeRan ? null : (
          <p className="chart-note">axe-core didn&rsquo;t run, so its rules weren&rsquo;t checked at all.</p>
        )}
        {counts.interactionRan ? null : (
          <p className="chart-note">
            The keyboard walk and voice control check didn&rsquo;t run: this report is from before WCAG Checker had
            them.
          </p>
        )}
        {counts.reflowRan ? null : (
          <p className="chart-note">
            The reflow check didn&rsquo;t run: this report is from before WCAG Checker had it.
          </p>
        )}
        {counts.altRan ? null : (
          <p className="chart-note">
            The alt text check didn&rsquo;t run: this report is from before WCAG Checker had it.
          </p>
        )}
        {counts.structureRan ? null : (
          <p className="chart-note">
            The page structure check didn&rsquo;t run: this report is from before WCAG Checker had it.
          </p>
        )}
        {counts.exempt > 0 ? (
          <p className="chart-note">
            {plural(counts.exempt, "more piece of text was", "more pieces of text were")} measured below the contrast
            required but exempt, such as text in a disabled control.
          </p>
        ) : null}
        <Button className="measured-close" popoverTarget={MEASURED_ID} popoverTargetAction="hide">
          Close
        </Button>
      </div>
    </div>
  );
}

/** The fixes that clear the most failures, most first, each with the text before and after. */
function TopFixesSection({ report, failed }: { report: Report; failed: number }) {
  return (
    <section className="view-section" data-testid="top-fixes" data-lift>
      <h3 className="section-heading">Fixes that clear the most failures</h3>
      {failed === 0 ? <p>Nothing failed, so there are no fixes.</p> : <FixRows report={report} />}
    </section>
  );
}

function FixRows({ report }: { report: Report }) {
  let top: TopFixes;
  try {
    top = topFixes(report);
  } catch (error) {
    return (
      <p className="problem">
        These fixes can&rsquo;t be shown: {error instanceof Error ? error.message : String(error)}
      </p>
    );
  }
  const notes: string[] = [];
  if (top.more > 0) notes.push(`${plural(top.more, "more fix clears", "more fixes clear")} fewer.`);
  if (top.noSingleFix > 0) {
    notes.push(
      `${plural(top.noSingleFix, "group of failures has", "groups of failures have")} no one change that clears ${pluralWord(top.noSingleFix, "it", "them")}.`,
    );
  }
  return (
    <>
      {top.bars.length === 0 ? (
        <p>No single change clears a group of failures on this page.</p>
      ) : (
        <ol className="ruled fix-rows">
          {top.bars.map((bar) => (
            <li key={bar.key} className="split" data-key={bar.key}>
              <p className="fix-row-count">
                <span className="count-value">{bar.value}</span>
                {` ${pluralWord(bar.value, "failure it clears", "failures it clears")}`}
              </p>
              <div className="fix-row">
                <FixSamples group={bar.group} />
                <div>
                  <h4 className="fix-row-title">
                    {bar.label}
                    <Pause /> <LevelTag level={bar.level} />
                  </h4>
                  <p>{bar.group.affected}</p>
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="fix-rows-note">
        {notes.length > 0 ? `${notes.join(" ")} ` : ""}
        <a href="#fix-first-heading">What to fix first</a> lists every fix, level A first, with the CSS to copy.
      </p>
    </>
  );
}

/**
 * Where the problems are: what failed and what a person must check, by WCAG principle and level.
 * A grid on a wide window; on a phone, where four columns leave no room for the names, a block
 * for each principle with something found and a line for each without. Only one shows (globals.css).
 */
function ProblemsSection({ report, counts }: { report: Report; counts: Counts }) {
  // Nothing to place: no key and no row of "None found" for each principle, only that.
  if (counts.failed.total + counts.needsHuman.total === 0) {
    return (
      <section className="view-section bleed-soft" data-testid="problems" data-lift>
        <h3 className="section-heading">Where the problems are</h3>
        <p className="problems-lead" data-testid="problems-lead">
          <strong>{NO_PROBLEMS}</strong>
        </p>
      </section>
    );
  }
  const grid = problemGrid(report);
  const lead = problemsLead(grid, counts.failed.total > 0 && counts.failed.total === counts.failed.contrast);
  const found = grid.filter((row) => row.cells.some((cell) => cell.failed + cell.toCheck > 0));
  return (
    <section className="view-section bleed-soft" data-testid="problems" data-lift>
      <div className="split">
        <div>
          <h3 className="section-heading">Where the problems are</h3>
          <p className="problems-lead" data-testid="problems-lead">
            <strong>{lead.strong}</strong> {lead.then}
          </p>
          <ul className="problem-key">
            <li>
              <span className="problem-swatch problem-failed" aria-hidden="true" /> Failed
            </li>
            <li>
              <span className="problem-swatch problem-check" aria-hidden="true" /> Needs a human
            </li>
          </ul>
        </div>
        <div>
          <table className="problem-grid wide-only">
            <caption>By WCAG principle and level. Each is counted once, at its lowest level.</caption>
            <thead>
              <tr>
                <td />
                {grid[0]?.cells.map(({ level }) => (
                  <th key={level} scope="col">
                    {level}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {grid.map((row) => (
                <tr key={row.key} data-key={row.key}>
                  <th scope="row">
                    <span className="problem-name">{row.name}</span>
                    <Pause />
                    <span className="problem-question">{row.question}</span>
                  </th>
                  {row.cells.map((cell) => (
                    <td key={cell.level}>
                      <ProblemCell {...cell} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div className="narrow-only" data-testid="problems-narrow">
            {found.map((row) => (
              <div key={row.key} className="problem-block">
                <h4>{row.name}</h4>
                <p>{row.question}</p>
                <dl className="problem-levels">
                  {row.cells.map((cell) => (
                    <div key={cell.level}>
                      <dt>{cell.level}</dt>
                      <dd>
                        <ProblemCell {...cell} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
            <ul className="problem-none">
              {grid
                .filter((row) => !found.includes(row))
                .map((row) => (
                  <li key={row.key}>
                    <strong>{row.name}</strong> <span>None found</span>
                  </li>
                ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}

/** One square of the grid: what failed (red), what a person must check (orange), or 0. */
function ProblemCell({ failed, toCheck }: ProblemRow["cells"][number]) {
  if (failed === 0 && toCheck === 0) return <span className="problem-cell">0</span>;
  const part = (count: number, look: string, said: ReactNode) =>
    count > 0 && (
      <span className={`problem-part ${look}`}>
        {count}
        <span className="visually-hidden"> {said}</span>
      </span>
    );
  return (
    <span className="problem-cell problem-cell-found">
      {part(failed, "problem-failed", "failed ")}
      {part(toCheck, "problem-check", "for a person to check")}
    </span>
  );
}

function Conditions({ report }: { report: Report }) {
  const c = report.conditions;
  const notInside = [
    ...report.limitations.map((l) => limitationText(l.kind, l.count)),
    ...(report.axe !== null && report.axe.framesNotChecked > 0
      ? [
          `${plural(report.axe.framesNotChecked, "frame", "frames")} axe-core couldn't reach, so their content wasn't checked against its rules.`,
        ]
      : []),
  ];
  return (
    // A section under its heading, not named: a named section is a landmark, and the overview's
    // parts are found by their headings.
    <section className="view-section split conditions" data-lift>
      <h3 className="section-heading">How the page was scanned</h3>
      <dl className="facts">
        <div>
          <dt>Address</dt>
          <dd>
            <span className="url">{report.target.finalUrl}</span>
            {report.target.requestedUrl !== report.target.finalUrl && (
              <>
                {" "}
                (asked for <span className="url">{report.target.requestedUrl}</span>; the browser was redirected)
              </>
            )}
          </dd>
        </div>
        <div>
          <dt>Browser</dt>
          <dd>{c.browser}</dd>
        </div>
        <div>
          <dt>Window size</dt>
          <dd>
            {c.viewportWidth} by {c.viewportHeight} CSS pixels
          </dd>
        </div>
        <div>
          <dt>Colour scheme</dt>
          <dd>
            {c.colorScheme === "dark" ? "Dark" : "Light"} was asked for,{" "}
            {c.colorSchemeTookEffect ? "and the page saw it." : "but the page didn't respond to it."}
          </dd>
        </div>
        <div>
          <dt>Waited for</dt>
          <dd>{c.waitedFor}</dd>
        </div>
        <div>
          <dt>Settling</dt>
          <dd>
            <SettledText settled={c.settled} />
          </dd>
        </div>
        <div>
          <dt>Not looked inside</dt>
          <dd>
            {notInside.length === 0 ? (
              "No frames or shadow roots were found."
            ) : notInside.length === 1 ? (
              // One thing isn't a list.
              notInside[0]
            ) : (
              <ul>
                {notInside.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            )}
          </dd>
        </div>
        <div>
          <dt>Other rules</dt>
          <dd>
            {report.axe === null
              ? "axe-core didn't run, so only text contrast was checked."
              : `axe-core ${report.axe.version}, ${plural(report.axe.rulesRun, "rule", "rules")} run.`}
          </dd>
        </div>
        <div>
          <dt>Screenshot</dt>
          <dd>
            {report.evidence === null
              ? "None taken."
              : `${report.evidence.file}, ${report.evidence.width} by ${report.evidence.height} pixels` +
                (report.evidence.clipped ? ". The page was taller, so only its top part was captured." : ".")}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function SettledText({ settled }: { settled: Report["conditions"]["settled"] }) {
  if (settled === null) {
    return <>Measured straight after loading, without scrolling or waiting for animations.</>;
  }
  const lines = [
    settled.scrollSteps === 0
      ? "The page fitted in the window, so there was nothing to scroll."
      : `Scrolled ${plural(settled.scrollSteps, "screen", "screens")} down and back to the top` +
        (settled.reachedBottom
          ? ", reaching the bottom."
          : ", but stopped before the bottom: reveals further down may not have run."),
  ];
  if (settled.animationsStillRunning > 0) {
    lines.push(
      `${plural(settled.animationsStillRunning, "animation was", "animations were")} still running when measured: text they move or fade may have been measured part-way.`,
    );
  }
  if (settled.endlessAnimationsPaused > 0) {
    lines.push(
      `${plural(settled.endlessAnimationsPaused, "endless animation was paused where it was", "endless animations were paused where they were")}.`,
    );
  }
  return <>{lines.join(" ")}</>;
}
