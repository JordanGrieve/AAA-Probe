// A check of several pages of one site, put together from each page's own report: the totals
// across the pages, one row per page, and one "What to fix first" for the site. Pure functions,
// tested in tests/unit/check.test.ts. Each page's full report stays its own permalink (/r/?id=);
// nothing here adds to a report's findings. Counts only, never a verdict (HANDOFF §10).
import { countsFor, groupClears, groupViews, type GroupView } from "./derive";
import type { OverviewCounts } from "./overview";
import { checkReport } from "./report";
import {
  failureCode,
  getAudit,
  type AuditResult,
  type Check,
  type CheckAudit,
  type FailureCode,
  type Fetch,
} from "./scan-api";
import { CHECK_PAGE_UNREADABLE } from "./words";

/** One page of a finished check, as the overview shows it. */
export type CheckPage =
  | { kind: "report"; id: string; url: string; counts: OverviewCounts; groups: GroupView[] }
  | { kind: "failed"; id: string; url: string; code: FailureCode }
  | { kind: "unreadable"; id: string; url: string; problem: string };

/**
 * A page from the check's entry and the GET of its audit (null when it wasn't fetched: a failed
 * page needs no report). A report that can't be read says why rather than counting as nothing.
 */
export function checkPage(entry: CheckAudit, answer: AuditResult | null): CheckPage {
  const { id, url } = entry;
  if (entry.status === "failed") return { kind: "failed", id, url, code: failureCode(entry) };
  if (entry.status !== "done") return { kind: "unreadable", id, url, problem: CHECK_PAGE_UNREADABLE.unfinished };
  if (answer === null || answer.kind !== "audit") {
    return { kind: "unreadable", id, url, problem: CHECK_PAGE_UNREADABLE.fetch };
  }
  const audit = answer.audit;
  if (audit.status === "failed") return { kind: "failed", id, url, code: failureCode(audit) };
  if (audit.status !== "done") return { kind: "unreadable", id, url, problem: CHECK_PAGE_UNREADABLE.unfinished };
  const parsed = checkReport(audit.report, "The page's report");
  if (!parsed.ok) return { kind: "unreadable", id, url, problem: parsed.message };
  // A report the checks let through can still be one the counts or fix groups can't be worked out
  // from (an axe section with no lists): that page can't be shown, and the rest still can.
  try {
    const groups: GroupView[] = groupViews(parsed.report);
    const counts = countsFor(parsed.report);
    return {
      kind: "report",
      id,
      url,
      counts: { failed: counts.failed.total, needsHuman: counts.needsHuman.total, notTested: counts.notTested.total },
      groups,
    };
  } catch (error) {
    return { kind: "unreadable", id, url, problem: error instanceof Error ? error.message : String(error) };
  }
}

/** How long the finished check's reports may take to arrive before the pages still waiting are said to be unreadable. */
export const REPORTS_DEADLINE_MS = 60_000;

/**
 * Every page of a finished check, each finished page's report fetched (GET /v1/audits/{id}). A
 * page that failed has no report to fetch: the check already says why. The fetches stop when
 * `leaving` is aborted (the page was left) or after `deadlineMs`: a connection that stalls would
 * otherwise leave the page "fetching" for ever, so those pages become unreadable instead. Never
 * throws. (A controller of its own rather than AbortSignal.any, which older browsers lack.)
 */
export async function fetchCheckPages(
  api: string,
  check: Check,
  leaving: AbortSignal,
  fetchFn: Fetch = fetch,
  deadlineMs = REPORTS_DEADLINE_MS,
): Promise<CheckPage[]> {
  const stop = new AbortController();
  const abort = () => stop.abort();
  const timer = setTimeout(abort, deadlineMs);
  leaving.addEventListener("abort", abort, { once: true });
  if (leaving.aborted) abort();
  try {
    const answers = await Promise.all(
      check.audits.map((entry) =>
        entry.status === "done" ? getAudit(api, entry.id, fetchFn, stop.signal) : Promise.resolve(null),
      ),
    );
    return check.audits.map((entry, index) => checkPage(entry, answers[index] ?? null));
  } finally {
    clearTimeout(timer);
    leaving.removeEventListener("abort", abort);
  }
}

/** The three counts summed across the pages whose reports could be read, and how many those were. */
export function checkTotals(pages: readonly CheckPage[]): OverviewCounts & { pages: number } {
  const totals = { failed: 0, needsHuman: 0, notTested: 0, pages: 0 };
  for (const page of pages) {
    if (page.kind !== "report") continue;
    totals.failed += page.counts.failed;
    totals.needsHuman += page.counts.needsHuman;
    totals.notTested += page.counts.notTested;
    totals.pages += 1;
  }
  return totals;
}

/** A fix that one or more pages share: the same rule, or the same colour change for the same text colour. */
export interface SiteFix {
  key: string;
  /** The first page's words for it ("Lighten blue-grey text #9397ab to #abb0c4 (AAA)"). */
  headline: string;
  level: GroupView["level"];
  criteria: string[];
  /** The first page's group, for its samples. */
  group: GroupView;
  /** Failures across every page it appears on. */
  failures: number;
  /** Whether one change clears them all (lib/derive.ts groupClears) on every page it appears on. */
  clears: boolean;
  /** The pages it appears on, in the check's order, with how many failures each. */
  pages: { id: string; url: string; failures: number }[];
}

const LEVEL_ORDER = ["A", "AA", "AAA"];

/**
 * Each page's fix groups merged across the pages, ranked as the engine ranks one page's
 * (service FixGroups.RANKING): level A before AA before AAA (no level last), then the most
 * failures cleared, then on the most pages, then in the order the check first met them.
 *
 * A rule is the same fix on every page (its group id names the rule). A contrast group's id names
 * the text colour and level, but its replacement colour depends on the grounds it sits on, so
 * two pages share a contrast fix only when they would make the same change.
 */
export function mergeFixes(pages: readonly CheckPage[]): SiteFix[] {
  const merged = new Map<string, SiteFix>();
  for (const page of pages) {
    if (page.kind !== "report") continue;
    for (const group of page.groups) {
      const key = group.kind === "rule" ? group.id : `${group.id}|${group.fixes.map((f) => f.colour).join(",")}`;
      const fix = merged.get(key) ?? {
        key,
        headline: group.headline,
        level: group.level,
        criteria: group.criteria,
        group,
        failures: 0,
        clears: true,
        pages: [],
      };
      fix.failures += group.count;
      fix.clears = fix.clears && groupClears(group);
      fix.pages.push({ id: page.id, url: page.url, failures: group.count });
      merged.set(key, fix);
    }
  }
  const order = [...merged.keys()];
  return [...merged.values()].sort(
    (a, b) =>
      levelRank(a.level) - levelRank(b.level) ||
      b.failures - a.failures ||
      b.pages.length - a.pages.length ||
      order.indexOf(a.key) - order.indexOf(b.key),
  );
}

function levelRank(level: GroupView["level"]): number {
  const rank = level === null ? -1 : LEVEL_ORDER.indexOf(level);
  return rank < 0 ? LEVEL_ORDER.length : rank;
}
