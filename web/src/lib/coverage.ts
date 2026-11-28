// The coverage view: every WCAG 2.2 criterion at the levels audited, and how far automated
// checks reached it (report.coverage, from the engine's content/wcag.json). Counts of criteria,
// never a percentage or a grade (HANDOFF §10).
import { withinLevel } from "./findings";
import type { Report } from "./report";
import type { CoverageFilters, CoverageStatus } from "./url-state";
import { probeLabel } from "./words";

export type CriterionCoverage = Report["coverage"]["criteria"][number];

export interface CoverageSummary {
  /** Criteria automated checks looked at, at least in part: checked or partly-checked. */
  looked: number;
  /** Every criterion that can be checked: all of them except the obsolete ones. */
  total: number;
  /** Criteria only a person can test here: not-checked. */
  needPerson: number;
  /** Criteria WCAG 2.2 marks obsolete (4.1.1), by number. */
  obsolete: string[];
}

export function coverageSummary(coverage: Report["coverage"]): CoverageSummary {
  const live = coverage.criteria.filter((c) => c.status !== "obsolete");
  const looked = live.filter((c) => c.status === "checked" || c.status === "partly-checked").length;
  return {
    looked,
    total: live.length,
    needPerson: live.filter((c) => c.status === "not-checked").length,
    obsolete: coverage.criteria.filter((c) => c.status === "obsolete").map((c) => c.criterion),
  };
}

/** The one-line summary that leads the coverage view. */
export function coverageSummaryText(summary: CoverageSummary): string {
  const criteria = summary.total === 1 ? "criterion" : "criteria";
  const other =
    summary.needPerson === 1 ? "The other 1 needs a person." : `The other ${summary.needPerson} need a person.`;
  return `Automated checks looked at ${summary.looked} of ${summary.total} WCAG 2.2 ${criteria} at least in part. ${other}`;
}

/** What each status means, in words. */
export function coverageStatusWords(status: CoverageStatus): string {
  switch (status) {
    case "checked":
      return "Checked by automation, with a person still checking what the note says";
    case "partly-checked":
      return "Partly checked: automation finds some problems, and a person must still test it";
    case "not-checked":
      return "Not checked: needs a person";
    case "obsolete":
      return "Obsolete in WCAG 2.2: nothing to check";
  }
}

/** A short name for a status, for the filter. */
export function coverageStatusLabel(status: CoverageStatus): string {
  switch (status) {
    case "checked":
      return "Checked";
    case "partly-checked":
      return "Partly checked";
    case "not-checked":
      return "Not checked: needs a person";
    case "obsolete":
      return "Obsolete";
  }
}

export function coverageMatches(criterion: CriterionCoverage, filters: CoverageFilters): boolean {
  return (
    (filters.status === null || criterion.status === filters.status) && withinLevel(criterion.level, filters.level)
  );
}

/** "axe-core: image-alt, label" and "Probe's contrast check: text-contrast", one line per check. */
export function rulesRanWords(criterion: CriterionCoverage): string[] {
  const lines: string[] = [];
  for (const probe of ["contrast", "keyboard", "voice", "reflow", "structure", "alt", "axe"] as const) {
    const rules = criterion.rules.filter((r) => r.probe === probe).map((r) => r.rule);
    if (rules.length > 0) lines.push(`${probeLabel(probe)}: ${rules.join(", ")}`);
  }
  return lines;
}
