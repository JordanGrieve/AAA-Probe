// The numbers behind the overview's five charts. Pure functions of the report, so the charts
// work the same for a dropped-in report and the bundled examples; tested in
// tests/unit/charts.test.ts. Counts only: never a percentage, a verdict or a grade (HANDOFF §10).
import { coverageStatusLabel, type CriterionCoverage } from "./coverage";
import { countsFor, groupClears, groupViews, type GroupView } from "./derive";
import { entriesFor, type Entry, type Level } from "./findings";
import type { Report } from "./report";
import { PRINCIPLE_NAMES } from "./words";

/** One bar: what it counts, in words, and how many. `key` is stable, for React and for tests. */
export interface Bar {
  key: string;
  label: string;
  value: number;
}

/** Failed, Needs a human and Not tested: the three counts, as one stacked bar. */
export function measuredBars(report: Report): Bar[] {
  const counts = countsFor(report);
  return [
    { key: "failed", label: "Failed", value: counts.failed.total },
    { key: "needs-human", label: "Needs a human", value: counts.needsHuman.total },
    { key: "not-tested", label: "Not tested", value: counts.notTested.total },
  ];
}

/** Every failure (contrast, axe-core, keyboard and voice), in report order. Exempt text isn't a failure. */
function failures(report: Report): Entry[] {
  return entriesFor(report).filter((e) => e.state === "failed");
}

const LEVELS: readonly Level[] = ["A", "AA", "AAA"];

/**
 * Failures by WCAG level, A, AA and AAA, every level shown even at 0. Each failure counts once,
 * at the lowest level it is about (findingLevel in findings.ts, the same as the level filter).
 */
export function failuresByLevel(report: Report): Bar[] {
  const list = failures(report);
  return LEVELS.map((level) => ({
    key: level,
    label: `Level ${level}`,
    value: list.filter((e) => e.level === level).length,
  }));
}

/** "1" for "1.4.3": the WCAG principle a criterion sits under, or null if it isn't one of the four. */
export function principleOf(criterion: string): "1" | "2" | "3" | "4" | null {
  const digit = criterion.trim().split(".")[0];
  return digit === "1" || digit === "2" || digit === "3" || digit === "4" ? digit : null;
}

/**
 * Failures by WCAG principle: Perceivable, Operable, Understandable and Robust, every one shown
 * even at 0. A failure listed against several criteria counts once, under the principle of its
 * first criterion (`about.criteria[0]`, the one the rule is mainly about), so the bars add up to
 * the number of failures. A failure whose first criterion isn't a WCAG number (or, against the
 * schema, has none) gets a fifth bar, shown only when there is one.
 */
export function failuresByPrinciple(report: Report): Bar[] {
  const principles = failures(report).map((e) => {
    const first = e.item.finding.about.criteria[0];
    return first === undefined ? null : principleOf(first);
  });
  const bars: Bar[] = (["1", "2", "3", "4"] as const).map((p) => ({
    key: p,
    label: `${p}. ${PRINCIPLE_NAMES[p]}`,
    value: principles.filter((x) => x === p).length,
  }));
  const none = principles.filter((x) => x === null).length;
  if (none > 0) {
    bars.push({ key: "none", label: "No WCAG criterion given", value: none });
  }
  return bars;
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

export interface CoverageBars {
  /** Checked, partly checked and not checked, at the levels audited. */
  bars: Bar[];
  /** Obsolete criteria (4.1.1), left out: there is nothing to check. */
  obsolete: number;
  /** The levels audited, as the report gives them. */
  levels: string[];
}

/** How many of the criteria at the audited levels automation checked, partly checked or didn't check. */
export function coverageBars(coverage: Report["coverage"]): CoverageBars {
  const count = (status: CriterionCoverage["status"]) => coverage.criteria.filter((c) => c.status === status).length;
  return {
    bars: (["checked", "partly-checked", "not-checked"] as const).map((status) => ({
      key: status,
      label: coverageStatusLabel(status),
      value: count(status),
    })),
    obsolete: count("obsolete"),
    levels: [...coverage.levels],
  };
}

/** The sum of the bars: what a stacked bar is out of. */
export function barTotal(bars: readonly Bar[]): number {
  return bars.reduce((sum, b) => sum + b.value, 0);
}

/** One part of the donut: an arc of a circle drawn as a dashed stroke (SVG stroke-dasharray). */
export interface DonutArc {
  key: string;
  /** The bar's place in the list: its pattern is pattern-<index + 1>. */
  index: number;
  /** stroke-dasharray: the arc's length, then the rest of the circle. */
  dashArray: string;
  /** stroke-dashoffset: where the arc starts, measured so the first starts at 12 o'clock. */
  dashOffset: string;
}

/** The donut's circle: its circumference is 100 (r = 100 / 2π), so arc lengths are easy to read in tests. */
export const DONUT_CIRCUMFERENCE = 100;
/** A white gap between parts, in the same units, so neighbouring parts never touch. */
export const DONUT_GAP = 1.2;

/**
 * The arcs of a donut of the bars: each as long as its share of the total, clockwise from the
 * top, with a gap after each. Bars at 0 draw nothing; a lone bar draws the whole ring with no
 * gap. Lengths only: the donut shows counts, written beside it, never a share as a number.
 */
export function donutArcs(bars: readonly Bar[]): DonutArc[] {
  const total = barTotal(bars);
  if (total <= 0) return [];
  const shown = bars.filter((b) => b.value > 0).length;
  const gap = shown > 1 ? DONUT_GAP : 0;
  const arcs: DonutArc[] = [];
  let start = 0;
  bars.forEach((bar, index) => {
    if (bar.value <= 0) return;
    const length = barLength(bar.value, total) * DONUT_CIRCUMFERENCE;
    const drawn = Math.max(0.5, length - gap);
    arcs.push({
      key: bar.key,
      index,
      dashArray: `${round(drawn)} ${round(DONUT_CIRCUMFERENCE - drawn)}`,
      // SVG starts a circle's stroke at 3 o'clock; a quarter turn back starts it at 12.
      dashOffset: `${round(DONUT_CIRCUMFERENCE / 4 - start)}`,
    });
    start += length;
  });
  return arcs;
}

function round(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/**
 * How long a bar is drawn, from 0 to 1 of the space it has: its value over the largest (or the
 * total, for a stacked bar). 0 when there is nothing to draw, so an empty chart has no bars.
 */
export function barLength(value: number, outOf: number): number {
  if (outOf <= 0 || value <= 0) return 0;
  return Math.min(1, value / outOf);
}
