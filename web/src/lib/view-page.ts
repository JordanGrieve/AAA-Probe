import type { Report } from "./report";

/** A report ready to show: a bundled example, or a hosted scan's (lib/scan-api.ts). */
export interface ViewPage {
  key: string;
  /** Null when the report couldn't be read; `problem` says why. */
  report: Report | null;
  /** The bundled file's URL for the examples, or the scanner's address for a hosted scan. */
  imageUrl: string | null;
  /** The reflow check's screenshot (report.reflow.evidence), 320 pixels wide, the same way; null without one. */
  reflowImageUrl: string | null;
  screenshotProblem: string | null;
  problem: string | null;
}
