// A hosted scan's report as one .zip to keep: the report (.json) and the screenshots it names, so
// opening the .zip in the viewer (/view/) shows the same report, crops and all, later and offline.
import { zipSync } from "fflate";
import type { Report } from "./report";

export interface ReportZip {
  /** The file name to save it under, such as wcag-checker-example.com-2026-11-25.zip. */
  name: string;
  data: Uint8Array;
}

/** A name for the download from the page's host and the scan's date, safe on any file system. */
export function reportZipName(report: Report): string {
  let host = "page";
  try {
    host = new URL(report.target.finalUrl).hostname || "page";
  } catch {
    // A report always has an address, but a name is still given without one.
  }
  const day = report.target.scannedAt.slice(0, 10);
  return `wcag-checker-${host.replace(/[^a-z0-9.-]/gi, "-")}-${day}.zip`;
}

/**
 * The .zip: report.json and, when given, the screenshot under the name the report gives it
 * (report.evidence.file) and the reflow check's under its own (report.reflow.evidence.file),
 * which is how the viewer pairs them.
 */
export function reportZip(
  report: Report,
  screenshot: Uint8Array | null,
  reflowScreenshot: Uint8Array | null = null,
): ReportZip {
  const files: Record<string, Uint8Array | [Uint8Array, { level: 0 }]> = {
    "report.json": new TextEncoder().encode(JSON.stringify(report, null, 2)),
  };
  if (screenshot !== null && report.evidence !== null) {
    // A JPEG or PNG is compressed already: stored as it is, the .zip is as small and quicker.
    files[report.evidence.file] = [screenshot, { level: 0 }];
  }
  const reflowEvidence = report.reflow?.evidence ?? null;
  if (reflowScreenshot !== null && reflowEvidence !== null) {
    files[reflowEvidence.file] = [reflowScreenshot, { level: 0 }];
  }
  return { name: reportZipName(report), data: zipSync(files, { level: 6, mtime: new Date(report.target.scannedAt) }) };
}
