// The Narrow screen tab (components/ReflowView.tsx): what the reflow check found with the page
// 320 pixels wide (WCAG 1.4.10), from the report's reflow section. Pure functions, tested in
// tests/unit/reflow.test.ts.
import type { Reflow } from "./report";

/** The list's limit in the engine (probes/reflow.js MAX_ELEMENTS). */
const LISTED = 20;

/** How the page took the narrow window, in one sentence. */
export function reflowSentence(reflow: Reflow | null): string {
  if (reflow === null) {
    return "The reflow check didn't run: this report is from before WCAG Checker had it.";
  }
  const at = `At ${reflow.width} pixels wide, the width of a 1280 pixel window zoomed in four times,`;
  if (reflow.pageWidth <= reflow.width && !reflow.cutOff) {
    return `${at} nothing reached past the window's right edge.`;
  }
  const what = reflow.cutOff
    ? "the page cuts off what reaches past the window's right edge."
    : `the page was ${reflow.pageWidth.toLocaleString("en-GB")} pixels wide, so it scrolls sideways.`;
  return `${at} ${what}${reflow.limited ? ` Only the first ${LISTED} elements are listed.` : ""}`;
}

/**
 * Where the window's right edge falls on the reflow screenshot, as a share of its width (0 to 100),
 * or null when nothing reached past it or there is no screenshot.
 */
export function edgePlace(reflow: Reflow): number | null {
  const evidence = reflow.evidence;
  if (evidence === null || evidence.width <= reflow.width || reflow.pageWidth <= reflow.width) return null;
  return (reflow.width / evidence.width) * 100;
}
