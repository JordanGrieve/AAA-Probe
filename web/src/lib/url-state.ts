// What the viewer is showing, kept in the address so a view can be shared:
//
//   ?tab=needs-human&level=AA&owner=design&rule=image-alt&probe=axe&cstatus=not-checked&clevel=A
//   #finding-<encoded key>            (the finding detail; see finding-key.ts)
//
// The query holds the report's tab and the filters; the fragment holds the open finding. Default
// values are left out, so the overview with no filters has a clean address. Values this viewer
// doesn't know are ignored rather than guessed at.
//
// Links made before the report had tabs still open what they showed: a query with findings
// filters and no tab opens the Failed list (the findings' first tab then), one with only
// coverage filters opens Coverage, and the old report navigation's fragments (#coverage-heading and the
// rest) choose their tab (tabForFragment).
import { isOneOf } from "./one-of";
import {
  NO_FILTERS,
  OWNERS,
  PROBES,
  TABS,
  anyFilter,
  type Filters,
  type Owner,
  type Probe,
  type Tab,
} from "./findings";

export type CoverageStatus = "checked" | "partly-checked" | "not-checked" | "obsolete";
export const COVERAGE_STATUSES: readonly CoverageStatus[] = ["checked", "partly-checked", "not-checked", "obsolete"];

export interface CoverageFilters {
  status: CoverageStatus | null;
  /** Criteria up to this level, as for findings; null is every level. */
  level: "A" | "AA" | null;
}

/** The report's tabs, in the order the tab bar shows them. Three of them are the findings lists. */
export type ReportTab = "overview" | "fix-first" | Tab | "structure" | "keyboard" | "reflow" | "coverage";

/** The tabs of what the scan found, first in the tab bar. */
export const RESULT_TABS: readonly ReportTab[] = ["overview", "fix-first", ...TABS];

/** The tabs of the page checks, after them (behind the bar's More button on a tablet). */
export const CHECK_TABS: readonly ReportTab[] = ["structure", "keyboard", "reflow", "coverage"];

export const REPORT_TABS: readonly ReportTab[] = [...RESULT_TABS, ...CHECK_TABS];

/** Whether a tab is one of the three findings lists (Failed, Needs a human, Not tested). */
export function isFindingsTab(tab: ReportTab): tab is Tab {
  return isOneOf(tab, TABS);
}

export interface ViewState {
  tab: ReportTab;
  filters: Filters;
  coverage: CoverageFilters;
}

export const NO_COVERAGE_FILTERS: CoverageFilters = { status: null, level: null };

export const DEFAULT_VIEW: ViewState = {
  tab: "overview",
  filters: NO_FILTERS,
  coverage: NO_COVERAGE_FILTERS,
};

const LEVEL_LIMITS = ["A", "AA"] as const;

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return isOneOf(value, allowed) ? value : null;
}

/**
 * The tab an address with no ?tab= shows: the Failed list when it filters findings, Coverage
 * when it filters only the coverage table, otherwise the overview. Links from before the tabs
 * put filters in the address without a tab, and showed those lists.
 */
export function impliedTab(filters: Filters, coverage: CoverageFilters): ReportTab {
  if (anyFilter(filters)) return "failed";
  if (coverage.status !== null || coverage.level !== null) return "coverage";
  return "overview";
}

/** Reads a location.search ("?tab=..." or ""). */
export function parseViewState(search: string): ViewState {
  const params = new URLSearchParams(search);
  const rule = params.get("rule");
  const filters: Filters = {
    level: oneOf(params.get("level"), LEVEL_LIMITS),
    owner: oneOf<Owner>(params.get("owner"), OWNERS),
    // Any rule id is accepted: a report from a newer axe-core may have rules this viewer has never seen.
    rule: rule === null || rule.trim() === "" ? null : rule,
    probe: oneOf<Probe>(params.get("probe"), PROBES),
  };
  const coverage: CoverageFilters = {
    status: oneOf<CoverageStatus>(params.get("cstatus"), COVERAGE_STATUSES),
    level: oneOf(params.get("clevel"), LEVEL_LIMITS),
  };
  return {
    tab: oneOf<ReportTab>(params.get("tab"), REPORT_TABS) ?? impliedTab(filters, coverage),
    filters,
    coverage,
  };
}

/**
 * The query for a state: "" when everything is at its default, otherwise "?..." in a fixed order.
 * The tab is written unless the filters alone would choose it again. `keep` goes first and is
 * never dropped: the hosted scan's report keeps its ?id= this way.
 */
export function serializeViewState(state: ViewState, keep: readonly [string, string][] = []): string {
  const params = new URLSearchParams(keep.map(([name, value]) => [name, value]));
  if (state.tab !== impliedTab(state.filters, state.coverage)) params.set("tab", state.tab);
  if (state.filters.level !== null) params.set("level", state.filters.level);
  if (state.filters.owner !== null) params.set("owner", state.filters.owner);
  if (state.filters.rule !== null) params.set("rule", state.filters.rule);
  if (state.filters.probe !== null) params.set("probe", state.filters.probe);
  if (state.coverage.status !== null) params.set("cstatus", state.coverage.status);
  if (state.coverage.level !== null) params.set("clevel", state.coverage.level);
  const query = params.toString();
  return query === "" ? "" : `?${query}`;
}

/** The fragment without its #, or null when there is none. */
export function fragmentOf(hash: string): string | null {
  const fragment = hash.startsWith("#") ? hash.slice(1) : hash;
  return fragment === "" ? null : fragment;
}

/**
 * The tab a fragment from the old report navigation points into, or null for any other
 * fragment (a finding's own, or none). "findings-heading" keeps a findings tab already chosen.
 */
export function tabForFragment(fragment: string | null, current: ReportTab): ReportTab | null {
  switch (fragment) {
    case "report-heading":
    case "at-a-glance":
    case "glance-heading":
      return "overview";
    case "fix-first-heading":
      return "fix-first";
    case "findings":
    case "findings-heading":
      return isFindingsTab(current) ? current : "failed";
    case "keyboard":
    case "keyboard-heading":
      return "keyboard";
    case "reflow":
    case "reflow-heading":
      return "reflow";
    case "structure":
    case "structure-heading":
      return "structure";
    case "coverage":
    case "coverage-heading":
      return "coverage";
    default:
      return null;
  }
}

/**
 * The heading each tab's view starts with (its id), for links and focus. The Overview's own
 * heading is for screen readers only, so focus there couldn't be seen: its first visible
 * heading, "At a glance", takes it.
 */
export const TAB_HEADINGS: Record<ReportTab, string> = {
  overview: "glance-heading",
  "fix-first": "fix-first-heading",
  failed: "findings-heading",
  "needs-human": "findings-heading",
  "not-tested": "findings-heading",
  keyboard: "keyboard-heading",
  reflow: "reflow-heading",
  structure: "structure-heading",
  coverage: "coverage-heading",
};
