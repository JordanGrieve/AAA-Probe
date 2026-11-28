import type { LoadedPage } from "./files";
import type { Report } from "./report";

/** A page ready to show: like LoadedPage, with the screenshot as a URL the browser can display. */
export interface ViewPage {
  key: string;
  report: Report | null;
  /** An object URL for opened files, or the bundled file's URL for the examples. */
  imageUrl: string | null;
  /** The reflow check's screenshot (report.reflow.evidence), 320 pixels wide, the same way; null without one. */
  reflowImageUrl: string | null;
  screenshotProblem: string | null;
  problem: string | null;
  unscanned: LoadedPage["unscanned"];
}

/** The name shown in the page list. */
export function pageLabel(page: ViewPage): string {
  if (page.report !== null) {
    const title = page.report.target.title.trim();
    return title === "" ? page.report.target.finalUrl : title;
  }
  if (page.unscanned !== null) {
    return `Not scanned: ${page.unscanned.url}`;
  }
  return `Couldn't be read: ${page.key}`;
}
