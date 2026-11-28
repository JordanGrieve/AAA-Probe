// The words at the top of a report: where it came from, the address and the screenshot's frame,
// and the overview's one plain sentence of what was measured. Pure functions, tested in
// tests/unit/overview.test.ts. Counts only: never a verdict, a grade or a percentage
// (HANDOFF §10). Nothing here says a page is fine: no failures is "nothing Probe measured
// failed", next to what wasn't measured and what only a person can check.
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

/** "And 60 of the 86 WCAG 2.2 criteria can only be checked by a person." */
export function criteriaLine(summary: CoverageSummary): string {
  const of = `of the ${plural(summary.total, "WCAG 2.2 criterion", "WCAG 2.2 criteria")}`;
  if (summary.needPerson === 0) {
    return `And automated checks looked at each ${of} at least in part: a person still checks what each one's note says.`;
  }
  return `And ${summary.needPerson} ${of} can only be checked by a person.`;
}

/** Where a report came from, from its page key: the small line above its title. */
export function reportSource(pageKey: string): string {
  if (pageKey.startsWith("example/")) return "Report · example";
  if (pageKey.startsWith("scan/")) return "Report · scanned by WCAG Checker's hosted scanner";
  return "Report · opened from a file, in this browser";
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
