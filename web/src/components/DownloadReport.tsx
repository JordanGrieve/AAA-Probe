"use client";

// "Download report" on a hosted scan's report: a .zip of the report and its screenshot
// (lib/report-download.ts), to keep after the scan's 30 days and to open again in the viewer.
import Link from "next/link";
import { useState } from "react";
import { VIEWER_PATH } from "@/lib/links";
import { reportZip } from "@/lib/report-download";
import type { ViewPage } from "@/lib/view-page";

type State = "idle" | "working" | "done" | "no-screenshot" | "failed";

/** A screenshot's bytes, or null when there is none or it can't be fetched (the zip is saved without it). */
async function image(url: string | null): Promise<Uint8Array | null> {
  if (url === null) return null;
  try {
    // Not from the cache: the report's <img> fetched it without CORS, and that cached copy can't
    // be read by a script.
    const answer = await fetch(url, { cache: "no-store" });
    return answer.ok ? new Uint8Array(await answer.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

export function DownloadReport({ page }: { page: ViewPage }) {
  const [state, setState] = useState<State>("idle");
  const report = page.report;
  if (report === null) return null;

  async function download() {
    if (report === null || state === "working") return;
    setState("working");
    const screenshot = report.evidence === null ? null : await image(page.imageUrl);
    const reflowScreenshot = report.reflow?.evidence ? await image(page.reflowImageUrl) : null;
    try {
      const zip = reportZip(report, screenshot, reflowScreenshot);
      const url = URL.createObjectURL(new Blob([zip.data as BlobPart], { type: "application/zip" }));
      const link = document.createElement("a");
      link.href = url;
      link.download = zip.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
      setState(screenshot === null && report.evidence !== null ? "no-screenshot" : "done");
    } catch {
      setState("failed");
    }
  }

  return (
    <span className="download-report">
      <button
        type="button"
        className="button"
        aria-disabled={state === "working" ? true : undefined}
        onClick={() => void download()}
      >
        {state === "working" ? "Preparing the download…" : "Download report"}
      </button>
      <span role="status" className={state === "idle" || state === "working" ? "visually-hidden" : "copy-status"}>
        {state === "done" && (
          <>
            Saved as a .zip. Open it later in <Link href={VIEWER_PATH}>Open a report</Link>.
          </>
        )}
        {state === "no-screenshot" &&
          "Saved the report without its screenshot, which couldn't be fetched, so it opens with no crops."}
        {state === "failed" && "The report couldn't be saved. Try again."}
      </span>
    </span>
  );
}
