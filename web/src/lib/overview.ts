// The words at the top of a report: where it came from, the address and the screenshot's frame,
// and the overview's one plain sentence of what was measured. Pure functions, tested in
// tests/unit/overview.test.ts. Counts only: never a verdict, a grade or a percentage
// (HANDOFF §10). Nothing here says a page is fine: no failures is "nothing Probe measured
// failed", next to what wasn't measured and what only a person can check.
import type { Report } from "./report";
import type { ProblemRow } from "./charts";
import type { CoverageSummary } from "./coverage";
import { plural } from "./words";

/** The three counts the overview leads with. */
export interface OverviewCounts {
  failed: number;
  needsHuman: number;
  notTested: number;
}

/**
 * One plain sentence (two, really) of what the scan measured:
 * "Nothing Probe measured failed. 1 finding needs a person to judge, and 31 pieces of text
 * weren't tested, each with a reason."
 */
export function overviewSentence({ failed, needsHuman, notTested }: OverviewCounts): string {
  const first =
    failed === 0
      ? "Nothing WCAG Checker measured failed."
      : `WCAG Checker found ${plural(failed, "failure", "failures")} in what it measured.`;
  const human =
    needsHuman === 0
      ? "nothing needs a person to judge"
      : `${plural(needsHuman, "finding needs", "findings need")} a person to judge`;
  const untested =
    notTested === 0
      ? "every piece of text found was measured"
      : notTested === 1
        ? "1 piece of text wasn't tested, with its reason"
        : `${notTested} pieces of text weren't tested, each with a reason`;
  const second = `${human}, and ${untested}.`;
  return `${first} ${second.charAt(0).toUpperCase()}${second.slice(1)}`;
}

/**
 * The overview's heading: how many failures, and how many things a person should look at. With no
 * failures it says nothing *measured* failed, never that the page is fine.
 */
export function overviewHeadline({ failed, needsHuman }: Pick<OverviewCounts, "failed" | "needsHuman">): string {
  const look = needsHuman === 0 ? "" : plural(needsHuman, "thing a person", "things a person") + " should look at";
  if (failed === 0) {
    return look === ""
      ? "Nothing that was measured failed"
      : `Nothing that was measured failed, and there ${needsHuman === 1 ? "is" : "are"} ${look}`;
  }
  return `This page has ${plural(failed, "failure", "failures")}${look === "" ? "" : `, and ${look}`}`;
}

/** "Of the 86 WCAG 2.2 criteria, a scan checks 2 and partly checks 32. The other 52 need a person." */
export function criteriaLine(summary: CoverageSummary): string {
  const of = `Of the ${plural(summary.total, "WCAG 2.2 criterion", "WCAG 2.2 criteria")}`;
  const rest =
    summary.needPerson === 0
      ? "A person still checks what each one's note says."
      : `The other ${plural(summary.needPerson, "needs", "need")} a person.`;
  return `${of}, a scan checks ${summary.checked} and partly checks ${summary.looked - summary.checked}. ${rest}`;
}

/**
 * What to take from where the problems are (problemGrid): what the failures have in common, and
 * the level to start at, which is the lowest with any, as What to fix first has it.
 */
export function problemsLead(grid: readonly ProblemRow[], allFaintText: boolean): { strong: string; then: string } {
  const total = grid.reduce((sum, row) => sum + failedIn(row), 0);
  if (total === 0)
    return { strong: "Nothing that was measured failed.", then: "What is left is for a person to check." };
  const most = [...grid].sort((a, b) => failedIn(b) - failedIn(a))[0]!;
  const all = total === 1 ? "The one failure is" : `All ${total} failures are`;
  let strong: string;
  if (allFaintText) strong = `${all} text that’s too faint.`;
  else if (failedIn(most) === total) strong = `${all} under ${most.name}.`;
  else strong = `${failedIn(most)} of the ${total} failures are under ${most.name}.`;
  const start = most.cells
    .map((_, level) => ({
      level: most.cells[level]!.level,
      count: grid.reduce((sum, row) => sum + row.cells[level]!.failed, 0),
    }))
    .find(({ count }) => count > 0)!;
  return {
    strong,
    then: `Start with ${start.count === total ? (total === 1 ? "it" : "them") : `the ${start.count === 1 ? "one" : start.count}`} at level ${start.level}.`,
  };
}

function failedIn(row: ProblemRow): number {
  return row.cells.reduce((sum, cell) => sum + cell.failed, 0);
}

/** The report's title: the page's own, or its address when it has none. */
export function reportTitle(report: Pick<Report, "target">): string {
  const title = report.target.title.trim();
  return title === "" ? report.target.finalUrl : title;
}

/** Where a report came from, from its page key: the small line above its title. */
export function reportSource(pageKey: string): string {
  return pageKey.startsWith("example/") ? "Report · example" : "Report · scanned by WCAG Checker's hosted scanner";
}

/** Whether an address can be opened from the report: http and https only (not file:, not javascript:). */
export function isWebAddress(address: string): boolean {
  try {
    const url = new URL(address);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

/**
 * A scanned page's address as a list shows it: without https://, which is on nearly all of them
 * and takes a phone's width, or a lone / at the end. Any other scheme stays: it is worth seeing.
 */
export function shownAddress(address: string): string {
  const bare = address.replace(/^https:\/\//i, "");
  return /^[^/?#]+\/$/.test(bare) ? bare.slice(0, -1) : bare;
}

/** The short name in the screenshot's frame: the host, or a file's name for a file: address. */
export function frameLabel(address: string): string {
  try {
    const url = new URL(address);
    if (url.host !== "") return url.host;
    const name = url.pathname
      .split("/")
      .filter((part) => part !== "")
      .pop();
    return name === undefined ? address : decodeURIComponent(name);
  } catch {
    return address;
  }
}
