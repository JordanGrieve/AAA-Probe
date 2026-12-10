// The numbers behind the overview's pictures. Pure functions of the report, so the charts
// work the same for a dropped-in report and the bundled examples; tested in
// tests/unit/charts.test.ts. Counts only: never a percentage, a verdict or a grade (HANDOFF §10).
import { countsFor, groupClears, groupViews, type GroupView } from "./derive";
import { entriesFor, type Level } from "./findings";
import type { Report } from "./report";
import { PRINCIPLE_NAMES } from "./words";

/** One bar: what it counts, in words, and how many. `key` is stable, for React and for tests. */
export interface Bar {
  key: string;
  label: string;
  value: number;
}

/** Failed, Needs a human and Not tested: the three counts, as the overview's rows. */
export function measuredBars(report: Report): Bar[] {
  const counts = countsFor(report);
  return [
    { key: "failed", label: "Failed", value: counts.failed.total },
    { key: "needs-human", label: "Needs a human", value: counts.needsHuman.total },
    { key: "not-tested", label: "Not tested", value: counts.notTested.total },
  ];
}

const LEVELS: readonly Level[] = ["A", "AA", "AAA"];

/** "1" for "1.4.3": the WCAG principle a criterion sits under, or null if it isn't one of the four. */
export function principleOf(criterion: string): "1" | "2" | "3" | "4" | null {
  const digit = criterion.trim().split(".")[0];
  return digit === "1" || digit === "2" || digit === "3" || digit === "4" ? digit : null;
}

/** A WCAG principle's row in the grid of where the problems are: what was found at each level. */
export interface ProblemRow {
  key: string;
  name: string;
  /** The principle as a plain question. */
  question: string;
  cells: { level: Level; failed: number; toCheck: number }[];
}

const PRINCIPLE_QUESTIONS = {
  "1": "Can people see or hear it?",
  "2": "Can people use it?",
  "3": "Is it clear?",
  "4": "Does it work with assistive tech?",
} as const;

/**
 * Where the problems are: what failed, and what a person must check, by WCAG principle and level,
 * every one shown even at 0. Each counts once: under the principle of its first criterion
 * (`about.criteria[0]`, the one its rule is mainly about), at the lowest level it is about
 * (findingLevel in findings.ts, as the level filter has it), so the grid adds up to the counts.
 * One whose first criterion isn't a WCAG number (or, against the schema, has none) gets a fifth
 * row, shown only when there is one.
 */
export function problemGrid(report: Report): ProblemRow[] {
  const entries = entriesFor(report).filter((e) => e.state !== "exempt");
  const placed = entries.map((e) => {
    const first = e.item.finding.about.criteria[0];
    return { state: e.state, level: e.level, principle: first === undefined ? null : principleOf(first) };
  });
  const row = (principle: ReturnType<typeof principleOf>, name: string, question: string): ProblemRow => ({
    key: principle ?? "none",
    name,
    question,
    cells: LEVELS.map((level) => {
      const here = placed.filter((e) => e.principle === principle && e.level === level);
      return {
        level,
        failed: here.filter((e) => e.state === "failed").length,
        toCheck: here.filter((e) => e.state === "needs-human").length,
      };
    }),
  });
  const rows = (["1", "2", "3", "4"] as const).map((p) => row(p, PRINCIPLE_NAMES[p], PRINCIPLE_QUESTIONS[p]));
  if (placed.some((e) => e.principle === null)) {
    rows.push(row(null, "No WCAG criterion given", "The rule doesn’t name one."));
  }
  return rows;
}

export interface TopFixes {
  /** The fix groups that clear the most failures, most first; ties keep the engine's order. */
  bars: (Bar & { level: string; group: GroupView })[];
  /** Groups that clear failures but are past the limit. */
  more: number;
  /** Contrast groups with no shared colour: they hold failures but no one change clears them. */
  noSingleFix: number;
}

/**
 * The fixes that clear the most failures, as bars of how many each clears. Only groups where
 * one change clears the whole group (groupClears). Sorted by that number, which differs from
 * the engine's order (level A first) that What to fix first keeps. Throws, like groupViews,
 * when a group points at a finding the report doesn't have.
 */
export function topFixes(report: Report, limit = 5): TopFixes {
  const views = groupViews(report);
  const clearing = views.filter(groupClears);
  // Array.prototype.sort is stable, so equal counts stay in the engine's order.
  const sorted = [...clearing].sort((a, b) => b.count - a.count);
  return {
    bars: sorted
      .slice(0, limit)
      .map((g) => ({ key: g.id, label: g.headline, value: g.count, level: g.level ?? "not given", group: g })),
    more: Math.max(0, sorted.length - limit),
    noSingleFix: views.length - clearing.length,
  };
}

/**
 * How long a bar is drawn, from 0 to 1 of the space it has: its value over the largest (or the
 * total, for a stacked bar). 0 when there is nothing to draw, so an empty chart has no bars.
 */
export function barLength(value: number, outOf: number): number {
  if (outOf <= 0 || value <= 0) return 0;
  return Math.min(1, value / outOf);
}
