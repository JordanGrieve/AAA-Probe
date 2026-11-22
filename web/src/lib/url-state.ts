// What the viewer is showing, kept in the address so a filtered view can be shared:
//
//   ?tab=needs-human&level=AA&owner=design&rule=image-alt&probe=axe&cstatus=not-checked&clevel=A
//   #finding-<encoded key>            (the finding detail; see finding-key.ts)
//
// The query holds the filters and the active tab; the fragment holds the open finding. Default
// values are left out, so an unfiltered view has a clean address. Values this viewer doesn't
// know are ignored rather than guessed at.
import { NO_FILTERS, OWNERS, PROBES, TABS, type Filters, type Owner, type Probe, type Tab } from "./findings";

export type CoverageStatus = "checked" | "partly-checked" | "not-checked" | "obsolete";
export const COVERAGE_STATUSES: readonly CoverageStatus[] = ["checked", "partly-checked", "not-checked", "obsolete"];

export interface CoverageFilters {
  status: CoverageStatus | null;
  /** Criteria up to this level, as for findings; null is every level. */
  level: "A" | "AA" | null;
}

export interface ViewState {
  tab: Tab;
  filters: Filters;
  coverage: CoverageFilters;
}

export const DEFAULT_VIEW: ViewState = {
  tab: "failed",
  filters: NO_FILTERS,
  coverage: { status: null, level: null },
};

const LEVEL_LIMITS = ["A", "AA"] as const;

function oneOf<T extends string>(value: string | null, allowed: readonly T[]): T | null {
  return value !== null && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/** Reads a location.search ("?tab=..." or ""). */
export function parseViewState(search: string): ViewState {
  const params = new URLSearchParams(search);
  const rule = params.get("rule");
  return {
    tab: oneOf<Tab>(params.get("tab"), TABS) ?? DEFAULT_VIEW.tab,
    filters: {
      level: oneOf(params.get("level"), LEVEL_LIMITS),
      owner: oneOf<Owner>(params.get("owner"), OWNERS),
      // Any rule id is accepted: a report from a newer axe-core may have rules this viewer has never seen.
      rule: rule === null || rule.trim() === "" ? null : rule,
      probe: oneOf<Probe>(params.get("probe"), PROBES),
    },
    coverage: {
      status: oneOf<CoverageStatus>(params.get("cstatus"), COVERAGE_STATUSES),
      level: oneOf(params.get("clevel"), LEVEL_LIMITS),
    },
  };
}

/**
 * The query for a state: "" when everything is at its default, otherwise "?..." in a fixed order.
 * `keep` goes first and is never dropped: the hosted scan's report keeps its ?id= this way.
 */
export function serializeViewState(state: ViewState, keep: readonly [string, string][] = []): string {
  const params = new URLSearchParams(keep.map(([name, value]) => [name, value]));
  if (state.tab !== DEFAULT_VIEW.tab) params.set("tab", state.tab);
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
