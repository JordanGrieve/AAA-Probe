// Every finding in a report as one list the Findings view can filter, and the not-tested items
// grouped by reason. Pure functions, tested in tests/unit/findings.test.ts.
//
// Each finding is named by findingKey / findingAnchor (finding-key.ts): the list rows link to
// #<anchor>, and the detail is found again from the anchor.
import { findingAnchor, findingKey } from "./finding-key";
import type { ContrastFinding, HumanReview, NotTested, Report, RuleFinding } from "./report";

export type Owner = "design" | "development" | "content";
export type Level = "A" | "AA" | "AAA";
export type Probe = "contrast" | "axe" | "keyboard" | "voice" | "reflow" | "structure" | "alt";

/** The three tabs, of equal weight. Exempt text is shown under them, outside the tabs. */
export type Tab = "failed" | "needs-human" | "not-tested";
export const TABS: readonly Tab[] = ["failed", "needs-human", "not-tested"];

export const OWNERS: readonly Owner[] = ["design", "development", "content"];
export const PROBES: readonly Probe[] = ["contrast", "axe", "keyboard", "voice", "reflow", "structure", "alt"];

/** One finding, whichever list of the report it came from. */
export type DetailFinding =
  | { kind: "contrast"; state: "failed" | "exempt"; finding: ContrastFinding }
  | { kind: "contrast-review"; state: "needs-human"; finding: HumanReview }
  | { kind: "rule"; state: "failed" | "needs-human"; finding: RuleFinding };

export interface Entry {
  /** findingKey: the rule and the selector. */
  key: string;
  /** findingAnchor: the detail's id and the #fragment that opens it. */
  anchor: string;
  state: DetailFinding["state"];
  probe: Probe;
  rule: string;
  /** The lowest WCAG level the finding is about (see findingLevel). */
  level: Level;
  owners: Owner[];
  item: DetailFinding;
}

/**
 * The lowest WCAG level a finding is about, which is the level at which it first matters:
 * - contrast failures: AA when 1.4.3 is missed, otherwise AAA (only 1.4.6 is missed);
 * - contrast needing a human: AA when the worst pixel is below the AA ratio, otherwise AAA;
 * - a rule (axe-core's, or Probe's keyboard and voice rules): the rule's own level.
 */
export function findingLevel(item: DetailFinding): Level {
  switch (item.kind) {
    case "contrast":
      return item.finding.criteria.includes("1.4.3") ? "AA" : "AAA";
    case "contrast-review":
      return item.finding.worstRatio < item.finding.requiredAa ? "AA" : "AAA";
    case "rule":
      return item.finding.level;
  }
}

function entry(item: DetailFinding): Entry {
  return {
    key: findingKey(item.finding),
    anchor: findingAnchor(item.finding),
    state: item.state,
    probe: item.finding.probe,
    rule: item.finding.about.rule,
    level: findingLevel(item),
    owners: [...item.finding.about.owners],
    item,
  };
}

/**
 * Every finding in report order: failed (contrast, then axe-core, then keyboard and voice, then
 * reflow), needs a human (the same), exempt.
 */
export function entriesFor(report: Report): Entry[] {
  return [
    ...report.failed.map((finding) => entry({ kind: "contrast", state: "failed", finding })),
    ...(report.axe?.failed ?? []).map((finding) => entry({ kind: "rule", state: "failed", finding })),
    ...(report.interaction?.failed ?? []).map((finding) => entry({ kind: "rule", state: "failed", finding })),
    ...(report.reflow?.failed ?? []).map((finding) => entry({ kind: "rule", state: "failed", finding })),
    ...report.needsHuman.map((finding) => entry({ kind: "contrast-review", state: "needs-human", finding })),
    ...(report.axe?.needsHuman ?? []).map((finding) => entry({ kind: "rule", state: "needs-human", finding })),
    ...(report.interaction?.needsHuman ?? []).map((finding) => entry({ kind: "rule", state: "needs-human", finding })),
    ...(report.reflow?.needsHuman ?? []).map((finding) => entry({ kind: "rule", state: "needs-human", finding })),
    ...(report.structure?.needsHuman ?? []).map((finding) => entry({ kind: "rule", state: "needs-human", finding })),
    ...(report.images?.needsHuman ?? []).map((finding) => entry({ kind: "rule", state: "needs-human", finding })),
    ...report.exempt.map((finding) => entry({ kind: "contrast", state: "exempt", finding })),
  ];
}

/**
 * The finding whose anchor is `fragment` (a location.hash without the #), or null. Compared
 * decoded, so a link whose browser re-encoded some characters still opens the right finding.
 */
export function findByAnchor(report: Report, fragment: string): Entry | null {
  const wanted = safeDecode(fragment);
  if (wanted === null || !wanted.startsWith("finding-")) {
    return null;
  }
  return entriesFor(report).find((e) => safeDecode(e.anchor) === wanted) ?? null;
}

function safeDecode(text: string): string | null {
  try {
    return decodeURIComponent(text);
  } catch {
    return null;
  }
}

export interface Filters {
  /** Show findings up to this level: "A" is A only, "AA" is A and AA; null is every level. */
  level: "A" | "AA" | null;
  owner: Owner | null;
  rule: string | null;
  probe: Probe | null;
}

export const NO_FILTERS: Filters = { level: null, owner: null, rule: null, probe: null };

const LEVEL_ORDER: Record<Level, number> = { A: 1, AA: 2, AAA: 3 };

/** Whether a level is within "up to `limit`"; every level is when there is no limit. */
export function withinLevel(level: Level, limit: Filters["level"]): boolean {
  return limit === null || LEVEL_ORDER[level] <= LEVEL_ORDER[limit];
}

export function matches(e: Entry, filters: Filters): boolean {
  return (
    withinLevel(e.level, filters.level) &&
    (filters.owner === null || e.owners.includes(filters.owner)) &&
    (filters.rule === null || e.rule === filters.rule) &&
    (filters.probe === null || e.probe === filters.probe)
  );
}

/** The contrast probe's rule: every not-tested item comes from it. */
export const CONTRAST_RULE = "text-contrast";

/**
 * Not-tested items were never measured, so they have no level and no owner: those two filters
 * don't apply to them. The rule and probe filters do (they all come from the contrast check).
 */
export function notTestedMatches(item: NotTested, filters: Filters): boolean {
  return (
    (filters.rule === null || filters.rule === CONTRAST_RULE) &&
    (filters.probe === null || filters.probe === item.probe)
  );
}

export function anyFilter(filters: Filters): boolean {
  return filters.level !== null || filters.owner !== null || filters.rule !== null || filters.probe !== null;
}

/** The rules in a report, for the rule filter: each with how many findings it has. */
export function ruleOptions(report: Report): { rule: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const e of entriesFor(report)) {
    counts.set(e.rule, (counts.get(e.rule) ?? 0) + 1);
  }
  if (report.notTested.length > 0) {
    counts.set(CONTRAST_RULE, (counts.get(CONTRAST_RULE) ?? 0) + report.notTested.length);
  }
  return [...counts.entries()]
    .map(([rule, count]) => ({ rule, count }))
    .sort((a, b) => a.rule.localeCompare(b.rule, "en"));
}

export interface TabCount {
  shown: number;
  total: number;
}

/** Shown and total per tab, and for the exempt list under the tabs. */
export function tabCounts(report: Report, filters: Filters): Record<Tab | "exempt", TabCount> {
  const entries = entriesFor(report);
  const count = (state: Entry["state"]): TabCount => {
    const inState = entries.filter((e) => e.state === state);
    return { shown: inState.filter((e) => matches(e, filters)).length, total: inState.length };
  };
  return {
    failed: count("failed"),
    "needs-human": count("needs-human"),
    "not-tested": {
      shown: report.notTested.filter((item) => notTestedMatches(item, filters)).length,
      total: report.notTested.length,
    },
    exempt: count("exempt"),
  };
}

/** The order reasons are listed in: the ones people most often ask about first. */
export const REASON_ORDER: readonly NotTested["reason"][] = [
  "visually-hidden",
  "hidden",
  "zero-size",
  "obscured-or-offscreen",
  "background-clipped-text",
  "transparent",
  "unresolvable-colour",
  "no-ground-pixels",
  "loading-skeleton",
  "scan-limit-reached",
];

/** Not-tested items grouped by reason, in REASON_ORDER, each group in report order. Empty groups are left out. */
export function notTestedByReason(items: NotTested[]): { reason: NotTested["reason"]; items: NotTested[] }[] {
  return REASON_ORDER.map((reason) => ({ reason, items: items.filter((item) => item.reason === reason) })).filter(
    (group) => group.items.length > 0,
  );
}
