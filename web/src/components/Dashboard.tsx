// The overview's five charts, as cards: what was measured (a donut of the three results with
// their total), failures by level, coverage, the fixes that clear most, and failures by WCAG
// principle. Plain SVG, HTML and CSS, no chart library. Each card has a visible heading, its
// numbers printed beside the drawing, and a table of the same numbers that opens. Parts are
// told apart by labels and patterns, never by colour alone. Counts only: no verdict, no grade,
// no percentage (HANDOFF §10). The numbers come from lib/charts.ts.
import type { ReactNode } from "react";
import {
  DONUT_CIRCUMFERENCE,
  barLength,
  barTotal,
  coverageBars,
  donutArcs,
  failuresByLevel,
  failuresByPrinciple,
  measuredBars,
  topFixes,
  type Bar,
  type TopFixes,
} from "@/lib/charts";
import { countsFor, type Counts, type GroupView } from "@/lib/derive";
import type { Report } from "@/lib/report";
import { levelsWords, plural, pluralWord, probeLabel } from "@/lib/words";
import { Swatch } from "./Swatch";

export function Dashboard({ report }: { report: Report }) {
  const measured = measuredBars(report);
  const coverage = coverageBars(report.coverage);
  const failed = countsFor(report).failed.total;
  return (
    <section id="at-a-glance" className="dashboard" aria-labelledby="glance-heading">
      <h3 id="glance-heading" tabIndex={-1}>
        At a glance
      </h3>
      <p className="section-lead">Counts of what this scan measured, drawn from the report. They are not a grade.</p>
      <div className="charts">
        <Chart
          id="chart-measured"
          title="What was measured"
          table={{ head: ["Result", "Findings"], rows: rowsOf(measured) }}
        >
          <Donut bars={measured} />
          <p className="chart-note">
            Counts, not a grade. Needs a human and Not tested are as much a part of the result as Failed.
          </p>
          <MeasuredDetail counts={countsFor(report)} />
        </Chart>

        <LevelChart bars={failuresByLevel(report)} failed={failed} />

        <Chart
          id="chart-coverage"
          title="Coverage of WCAG 2.2 criteria"
          table={{ head: ["Status", "Criteria"], rows: rowsOf(coverage.bars) }}
        >
          <BarList bars={coverage.bars} />
          <p className="chart-note">
            Of {plural(barTotal(coverage.bars), "criterion", "criteria")} at {levelsWords(coverage.levels)}.
            {coverage.obsolete > 0
              ? ` ${plural(coverage.obsolete, "obsolete criterion is", "obsolete criteria are")} left out.`
              : ""}{" "}
            Not checked means only a person can test it. <a href="#coverage-heading">The coverage table</a> lists each
            one.
          </p>
        </Chart>

        <FixesChart report={report} failed={failed} />
        <PrincipleChart bars={failuresByPrinciple(report)} failed={failed} />
      </div>
    </section>
  );
}

/**
 * The three results as a ring, each part as long as its count's share, with the total in the
 * middle. The ring is a picture (aria-hidden): the key beside it and the table carry the numbers.
 */
export function Donut({ bars }: { bars: Bar[] }) {
  const total = barTotal(bars);
  const arcs = donutArcs(bars);
  const radius = DONUT_CIRCUMFERENCE / (2 * Math.PI);
  const size = radius * 2 + 10;
  const centre = size / 2;
  return (
    <div className="donut-wrap">
      <div className="donut-figure" data-testid="donut">
        <svg className="donut" viewBox={`0 0 ${size} ${size}`} aria-hidden="true" focusable="false">
          <circle className="donut-track" cx={centre} cy={centre} r={radius} />
          {arcs.map((arc) => (
            <circle
              key={arc.key}
              className={`donut-arc donut-arc-${arc.index + 1}`}
              data-key={arc.key}
              cx={centre}
              cy={centre}
              r={radius}
              strokeDasharray={arc.dashArray}
              strokeDashoffset={arc.dashOffset}
            />
          ))}
        </svg>
        {/* The total in the ring's hole: HTML text on the card's white, laid over the picture (as SVG
            text, WCAG Checker's own scan couldn't tell its background from the ring's). */}
        <p className="donut-middle" aria-hidden="true">
          <span className="donut-total">{total}</span>
          <span className="donut-unit">{pluralWord(total, "finding", "findings")}</span>
        </p>
      </div>
      <div className="donut-key">
        <p className="donut-sum">
          <span className="bar-value">{total}</span> {pluralWord(total, "finding", "findings")} in all
        </p>
        <ul className="chart-key">
          {bars.map((bar, i) => (
            <li key={bar.key} data-key={bar.key}>
              <span className={`key-sample pattern-${i + 1}`} aria-hidden="true" />
              <span className="key-label">{bar.label}</span> <span className="bar-value">{bar.value}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

// What each result is made of: text the contrast check measured, elements axe-core checked, and
// what the keyboard walk and voice control check found.
function MeasuredDetail({ counts }: { counts: Counts }) {
  return (
    <details className="measured-more">
      <summary>What each count is made of</summary>
      <ul className="measured-detail chart-note">
        <li>
          <strong>Failed:</strong> {plural(counts.failed.contrast, "piece of text", "pieces of text")} below the
          contrast required, {plural(counts.failed.axe, "element", "elements")} failing an axe-core rule,{" "}
          {plural(counts.failed.interaction, "element", "elements")} failing a keyboard or voice control check, and{" "}
          {plural(counts.failed.reflow, "element", "elements")} running past the edge with the page 320 pixels wide.
        </li>
        <li>
          <strong>Needs a human:</strong> {plural(counts.needsHuman.contrast, "piece of text", "pieces of text")} whose
          contrast a person must judge, {plural(counts.needsHuman.axe, "element", "elements")} axe-core couldn&rsquo;t
          decide, {plural(counts.needsHuman.interaction, "element", "elements")} the keyboard and voice control checks
          leave to a person, {plural(counts.needsHuman.reflow, "element", "elements")} the reflow check leaves to a
          person, {plural(counts.needsHuman.structure, "item", "items")} in the page&rsquo;s headings and landmarks for
          a person to check, and {plural(counts.needsHuman.alt, "picture", "pictures")} whose alt text a person should
          look at.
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
          The keyboard walk and voice control check didn&rsquo;t run: this report is from before WCAG Checker had them.
        </p>
      )}
      {counts.reflowRan ? null : (
        <p className="chart-note">The reflow check didn&rsquo;t run: this report is from before WCAG Checker had it.</p>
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
    </details>
  );
}

/**
 * A chart with nothing to draw because nothing failed: the words, beside a plain 0 in a ring.
 * No tick and nothing that reads as a result: only that there were no failures to count.
 */
function NoFailures({ children }: { children: ReactNode }) {
  return (
    <p className="chart-empty" data-testid="chart-empty">
      <span className="zero-ring" aria-hidden="true">
        0
      </span>
      <span>{children}</span>
    </p>
  );
}

function LevelChart({ bars, failed }: { bars: Bar[]; failed: number }) {
  return (
    <Chart
      id="chart-levels"
      title="Failures by WCAG level"
      table={failed === 0 ? null : { head: ["Level", "Failures"], rows: rowsOf(bars) }}
    >
      {failed === 0 ? <NoFailures>No failures at any level</NoFailures> : <BarList bars={bars} />}
      <p className="chart-note">
        Each failure counts once, at the lowest level it falls short of. Text below the AA contrast counts at AA, even
        though it also misses AAA.
      </p>
    </Chart>
  );
}

function PrincipleChart({ bars, failed }: { bars: Bar[]; failed: number }) {
  return (
    <Chart
      id="chart-principles"
      title="Failures by WCAG principle"
      table={failed === 0 ? null : { head: ["Principle", "Failures"], rows: rowsOf(bars) }}
    >
      {failed === 0 ? <NoFailures>No failures under any principle</NoFailures> : <BarList bars={bars} />}
      <p className="chart-note">
        The principle is the first number of the WCAG criterion. A failure listed against more than one criterion counts
        once, under its first: one listed against 2.4.4 and 4.1.2 counts under Operable.
      </p>
    </Chart>
  );
}

function FixesChart({ report, failed }: { report: Report; failed: number }) {
  if (failed === 0) {
    return (
      <Chart id="chart-fixes" title="Fixes that clear the most failures" table={null} wide>
        <NoFailures>Nothing failed, so no fixes</NoFailures>
      </Chart>
    );
  }
  let top: TopFixes;
  try {
    top = topFixes(report);
  } catch (error) {
    return (
      <Chart id="chart-fixes" title="Fixes that clear the most failures" table={null} wide>
        <p className="problem">
          This chart can&rsquo;t be drawn: {error instanceof Error ? error.message : String(error)}
        </p>
      </Chart>
    );
  }
  const notes: string[] = [];
  if (top.more > 0) notes.push(`${plural(top.more, "more fix clears", "more fixes clear")} fewer.`);
  if (top.noSingleFix > 0) {
    notes.push(
      `${plural(top.noSingleFix, "group of failures has", "groups of failures have")} no one change that clears ${pluralWord(top.noSingleFix, "it", "them")}: see What to fix first.`,
    );
  }
  return (
    <Chart
      id="chart-fixes"
      title="Fixes that clear the most failures"
      wide
      table={
        top.bars.length === 0
          ? null
          : { head: ["Fix", "Level", "Failures it clears"], rows: top.bars.map((b) => [b.label, b.level, b.value]) }
      }
    >
      {top.bars.length === 0 ? (
        <p>No single change clears a group of failures on this page.</p>
      ) : (
        <ol className="fix-cards">
          {top.bars.map((bar) => (
            <FixCard key={bar.key} bar={bar} largest={top.bars[0]?.value ?? 0} />
          ))}
        </ol>
      )}
      <p className="chart-note">
        Most failures cleared first. <a href="#fix-first-heading">What to fix first</a> lists every fix in WCAG
        Checker&rsquo;s order, level A first, with the CSS to copy.
        {notes.length > 0 ? ` ${notes.join(" ")}` : ""}
      </p>
    </Chart>
  );
}

/** One fix as a card: before and after samples, the change, what it touches, and how many failures it clears. */
function FixCard({ bar, largest }: { bar: TopFixes["bars"][number]; largest: number }) {
  const group: GroupView = bar.group;
  return (
    <li className="fix-card bar-row" data-key={bar.key}>
      <div className="fix-card-samples">
        {group.kind === "contrast" && group.now[0] !== undefined && group.fixes[0]?.swatches[0] !== undefined ? (
          <>
            <Swatch {...group.now[0]} size="small" />
            <span className="fix-card-arrow" aria-hidden="true">
              →
            </span>
            <Swatch {...group.fixes[0].swatches[0]} size="small" />
          </>
        ) : (
          <span className="fix-card-rule" aria-hidden="true">
            {group.level ?? "?"}
          </span>
        )}
      </div>
      <div className="fix-card-text">
        <p className="fix-card-title bar-label">{bar.label}</p>
        <p className="fix-card-why">
          {group.affected}
          {group.kind === "contrast" ? " · verified in the page" : ` · ${probeLabel(group.probe)} rule ${group.rule}`} ·
          level {bar.level}
        </p>
      </div>
      <p className="fix-card-count">
        <span className="bar-value">{bar.value}</span>
        <span className="fix-card-unit">{pluralWord(bar.value, "failure it clears", "failures it clears")}</span>
      </p>
      {/* Kept for the bar's length, against the largest: a thin bar along the card's foot. */}
      <span className="fix-card-bar" aria-hidden="true">
        <span className="bar-fill" style={{ width: `${barLength(bar.value, largest) * 100}%` }} />
      </span>
    </li>
  );
}

interface Table {
  head: string[];
  rows: (string | number)[][];
}

function rowsOf(bars: Bar[]): (string | number)[][] {
  return bars.map((b) => [b.label, b.value]);
}

/** One chart card: its heading, the drawing, and the same numbers as a table a person can open. */
function Chart({
  id,
  title,
  table,
  wide = false,
  children,
}: {
  id: string;
  title: string;
  table: Table | null;
  wide?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={wide ? "chart card chart-wide" : "chart card"}
      aria-labelledby={`${id}-heading`}
      data-testid={id}
    >
      <h4 id={`${id}-heading`}>{title}</h4>
      {children}
      {table !== null && (
        <details className="chart-data">
          <summary>Table: {title}</summary>
          <div className="table-scroll">
            <table className="data-table">
              <caption>{title}</caption>
              <thead>
                <tr>
                  {table.head.map((h) => (
                    <th key={h} scope="col">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map(([first, ...rest], row) => (
                  <tr key={`${row}-${first}`}>
                    <th scope="row">{first}</th>
                    {rest.map((cell, i) => (
                      <td key={i}>{cell}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      )}
    </section>
  );
}

/** Horizontal bars, one per row, each as long as its value against the largest. */
export function BarList({ bars }: { bars: Bar[] }) {
  const largest = Math.max(0, ...bars.map((b) => b.value));
  return (
    <ul className="bar-list">
      {bars.map((bar) => (
        <li key={bar.key} className="bar-row" data-key={bar.key}>
          <span className="bar-label">{bar.label}</span>
          <span className="bar-track" aria-hidden="true">
            {bar.value > 0 && (
              <span className="bar-fill" style={{ width: `${barLength(bar.value, largest) * 100}%` }} />
            )}
          </span>
          <span className="bar-value">{bar.value}</span>
        </li>
      ))}
    </ul>
  );
}
