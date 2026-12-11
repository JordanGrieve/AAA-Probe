// The coverage view: every WCAG 2.2 criterion at the levels audited, and how far automated
// checks reached it (report.coverage, from the engine's content/wcag.json). Counts of criteria,
// never a percentage or a grade (HANDOFF §10).
import { withinLevel } from "./findings";
import type { Report } from "./report";
import type { CoverageFilters, CoverageStatus } from "./url-state";
import { plural, pluralWord, probeLabel } from "./words";

export type CriterionCoverage = Report["coverage"]["criteria"][number];

export interface CoverageSummary {
  /** Criteria automated checks looked at, at least in part: checked or partly-checked. */
  looked: number;
  /** Of those, the ones checked as far as automation can. */
  checked: number;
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
    checked: live.filter((c) => c.status === "checked").length,
    total: live.length,
    needPerson: live.filter((c) => c.status === "not-checked").length,
    obsolete: coverage.criteria.filter((c) => c.status === "obsolete").map((c) => c.criterion),
  };
}

/**
 * The criteria in their three groups, by how far a scan reached them, for the landing page: what
 * each group is called and what that leaves to a person. The obsolete ones are left out.
 */
export function coverageByStatus(
  coverage: Report["coverage"],
): { status: CoverageStatus; title: string; note: string; criteria: CriterionCoverage[] }[] {
  const groups = [
    ["checked", "Checked", "By the scan, with a person checking what the note says."],
    ["partly-checked", "Partly checked", "The scan finds some problems. A person still tests them."],
    ["not-checked", "Only a person", "Each report says what to look at."],
  ] as const;
  return groups.map(([status, title, note]) => ({
    status,
    title,
    note,
    criteria: coverage.criteria.filter((c) => c.status === status),
  }));
}

/** The one-line summary that leads the coverage view. */
export function coverageSummaryText(summary: CoverageSummary): string {
  const criteria = pluralWord(summary.total, "criterion", "criteria");
  const other = `The other ${plural(summary.needPerson, "needs", "need")} a person.`;
  return `Automated checks looked at ${summary.looked} of ${summary.total} WCAG 2.2 ${criteria} at least in part. ${other}`;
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

/** What the scan found for a criterion on this page, in a few words. */
export function coverageFound(c: CriterionCoverage): string {
  if (c.status === "obsolete") return "nothing to check";
  if (c.rules.length === 0) return "not checked by automation";
  if (c.failed === 0 && c.needsHuman === 0) return "no findings";
  return `${c.failed} failed, ${c.needsHuman} for a person to decide`;
}

/** "A person still has to check 52 of the 86 criteria": the heading over the coverage. */
export function criteriaHeading({ needPerson, total }: { needPerson: number; total: number }): string {
  return `A person still has to check ${needPerson} of the ${plural(total, "criterion", "criteria")}`;
}
