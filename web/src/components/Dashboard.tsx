// The overview's five charts: what was measured, failures by level and by WCAG principle, the
// fixes that clear most, and coverage. Plain HTML and CSS, no chart library. Each chart has a
// visible heading, its numbers printed beside the bars, and a table of the same numbers that
// opens. Bars are told apart by their labels and patterns, never by colour alone. Counts only:
// no verdict, no grade, no percentage (HANDOFF §10). The numbers come from lib/charts.ts.
import type { ReactNode } from "react";
import {
  barLength,
  barTotal,
  coverageBars,
  failuresByLevel,
  failuresByPrinciple,
  measuredBars,
  topFixes,
  type Bar,
  type TopFixes,
} from "@/lib/charts";
import { countsFor, type Counts } from "@/lib/derive";
import type { Report } from "@/lib/report";
import { levelsWords, plural } from "@/lib/words";

export function Dashboard({ report }: { report: Report }) {
  const measured = measuredBars(report);
  const coverage = coverageBars(report.coverage);
  return (
    <section id="at-a-glance" className="dashboard" aria-labelledby="glance-heading">
      <h3 id="glance-heading">At a glance</h3>
      <p className="small">Counts of what this scan measured, drawn from the report. They are not a grade.</p>
      <div className="charts">
        <Chart id="chart-measured" title="What was measured" table={{ head: ["Result", "Findings"], rows: rowsOf(measured) }}>
          <StackedBar bars={measured} empty="Nothing was found to count on this page." />
          <p className="chart-note">
            {plural(barTotal(measured), "finding", "findings")} in all. Needs a human and Not tested are as much a
            part of the result as Failed.
          </p>
          <MeasuredDetail counts={countsFor(report)} />
        </Chart>

        <LevelChart bars={failuresByLevel(report)} />
        <PrincipleChart bars={failuresByPrinciple(report)} />
        <FixesChart report={report} />

        <Chart
          id="chart-coverage"
          title="Coverage of WCAG 2.2 criteria"
          table={{ head: ["Status", "Criteria"], rows: rowsOf(coverage.bars) }}
        >
          <StackedBar bars={coverage.bars} empty="The report lists no criteria." />
          <p className="chart-note">
            {plural(barTotal(coverage.bars), "criterion", "criteria")} at {levelsWords(coverage.levels)}.
            {coverage.obsolete > 0 ? ` ${plural(coverage.obsolete, "obsolete criterion is", "obsolete criteria are")} left out.` : ""}{" "}
            Not checked means only a person can test it. <a href="#coverage">The coverage table</a> lists each one.
          </p>
        </Chart>
      </div>
    </section>
  );
}

// What each result is made of: text the contrast check measured, and elements axe-core checked.
function MeasuredDetail({ counts }: { counts: Counts }) {
  return (
    <>
      <ul className="measured-detail chart-note">
        <li>
          <strong>Failed:</strong> {plural(counts.failed.contrast, "piece of text", "pieces of text")} below the
          contrast required, and {plural(counts.failed.axe, "element", "elements")} failing an axe-core rule.
        </li>
        <li>
          <strong>Needs a human:</strong> {plural(counts.needsHuman.contrast, "piece of text", "pieces of text")} whose
          contrast a person must judge, and {plural(counts.needsHuman.axe, "element", "elements")} axe-core
          couldn&rsquo;t decide.
        </li>
        <li>
          <strong>Not tested:</strong> {plural(counts.notTested.contrast, "piece of text", "pieces of text")} the
          contrast check skipped, each with a reason.
        </li>
      </ul>
      {counts.axeRan ? null : <p className="chart-note">axe-core didn&rsquo;t run, so its rules weren&rsquo;t checked at all.</p>}
      {counts.exempt > 0 ? (
        <p className="chart-note">
          {plural(counts.exempt, "more piece of text was", "more pieces of text were")} measured below the contrast
          required but exempt, such as text in a disabled control.
        </p>
      ) : null}
    </>
  );
}

function LevelChart({ bars }: { bars: Bar[] }) {
  return (
    <Chart id="chart-levels" title="Failures by WCAG level" table={{ head: ["Level", "Failures"], rows: rowsOf(bars) }}>
      <BarList bars={bars} />
      <p className="chart-note">
        Each failure counts once, at the lowest level it falls short of. Text below the AA contrast counts at AA, even
        though it also misses AAA.
      </p>
    </Chart>
  );
}

function PrincipleChart({ bars }: { bars: Bar[] }) {
  return (
    <Chart id="chart-principles" title="Failures by WCAG principle" table={{ head: ["Principle", "Failures"], rows: rowsOf(bars) }}>
      <BarList bars={bars} />
      <p className="chart-note">
        The principle is the first number of the WCAG criterion. A failure listed against more than one criterion counts
        once, under its first: one listed against 2.4.4 and 4.1.2 counts under Operable.
      </p>
    </Chart>
  );
}

function FixesChart({ report }: { report: Report }) {
  let top: TopFixes;
  try {
    top = topFixes(report);
  } catch (error) {
    return (
      <Chart id="chart-fixes" title="Fixes that clear the most failures" table={null}>
        <p className="problem">This chart can&rsquo;t be drawn: {error instanceof Error ? error.message : String(error)}</p>
      </Chart>
    );
  }
  const notes: string[] = [];
  if (top.more > 0) notes.push(`${plural(top.more, "more fix clears", "more fixes clear")} fewer.`);
  if (top.noSingleFix > 0) {
    notes.push(
      `${plural(top.noSingleFix, "group of failures has", "groups of failures have")} no one change that clears ${top.noSingleFix === 1 ? "it" : "them"}: see What to fix first.`,
    );
  }
  return (
    <Chart
      id="chart-fixes"
      title="Fixes that clear the most failures"
      table={
        top.bars.length === 0
          ? null
          : { head: ["Fix", "Level", "Failures it clears"], rows: top.bars.map((b) => [b.label, b.level, b.value]) }
      }
    >
      {top.bars.length === 0 ? (
        <p>No single change clears a group of failures on this page.</p>
      ) : (
        <BarList bars={top.bars} />
      )}
      <p className="chart-note">
        Most failures cleared first. What to fix first, below, lists every fix in Probe&rsquo;s order: level A first.
        {notes.length > 0 ? ` ${notes.join(" ")}` : ""}
      </p>
    </Chart>
  );
}

interface Table {
  head: string[];
  rows: (string | number)[][];
}

function rowsOf(bars: Bar[]): (string | number)[][] {
  return bars.map((b) => [b.label, b.value]);
}

/** One chart: its heading, the drawing, and the same numbers as a table a person can open. */
function Chart({ id, title, table, children }: { id: string; title: string; table: Table | null; children: ReactNode }) {
  return (
    <section className="chart" aria-labelledby={`${id}-heading`} data-testid={id}>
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
function BarList({ bars }: { bars: Bar[] }) {
  const largest = Math.max(0, ...bars.map((b) => b.value));
  return (
    <ul className="bar-list">
      {bars.map((bar) => (
        <li key={bar.key} className="bar-row" data-key={bar.key}>
          <span className="bar-label">{bar.label}</span>
          <span className="bar-track" aria-hidden="true">
            {bar.value > 0 && <span className="bar-fill" style={{ width: `${barLength(bar.value, largest) * 100}%` }} />}
          </span>
          <span className="bar-value">{bar.value}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * One bar split into parts, each as long as its share of the total. Each part has its own
 * pattern, repeated in the key beside its name and number, so colour is never the only cue.
 */
function StackedBar({ bars, empty }: { bars: Bar[]; empty: string }) {
  const total = barTotal(bars);
  return (
    <>
      {total === 0 ? (
        <p>{empty}</p>
      ) : (
        <div className="stacked-bar" aria-hidden="true">
          {bars.map((bar, i) =>
            bar.value > 0 ? (
              <span
                key={bar.key}
                className={`stacked-part pattern-${i + 1}`}
                style={{ width: `${barLength(bar.value, total) * 100}%` }}
              />
            ) : null,
          )}
        </div>
      )}
      <ul className="chart-key">
        {bars.map((bar, i) => (
          <li key={bar.key} data-key={bar.key}>
            <span className={`key-sample pattern-${i + 1}`} aria-hidden="true" />
            <span className="key-label">{bar.label}</span> <span className="bar-value">{bar.value}</span>
          </li>
        ))}
      </ul>
    </>
  );
}
