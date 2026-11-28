"use client";

// The whole viewer: opening files, the page list and the report. Everything happens in this
// browser tab; files are read with the File API and never sent anywhere.
import { useEffect, useRef, useState } from "react";
import { openDecisions, showPages } from "@/lib/decision-store";
import { buildSet, type InputFile } from "@/lib/files";
import { findByAnchor } from "@/lib/findings";
import { pageLabel, type ViewPage } from "@/lib/view-page";
import { plural } from "@/lib/words";
import { ExampleIntro } from "./ExampleIntro";
import { OpenPanel } from "./OpenPanel";
import { ReportView } from "./ReportView";
import { replaceAddress, useViewState } from "./useAddress";

interface Props {
  /**
   * One of the bundled example reports to show instead of opening files (lib/example.ts, read
   * by the example pages when the site is built), or null for the viewer. Given as data, so
   * the viewer's own code carries no example: /view/ loads them only when asked (openExample).
   */
  example: ViewPage | null;
  /** /example/ itself introduces its example (design B); /example/<name>/ shows the report alone. */
  intro?: boolean;
}

export function Viewer({ example, intro = false }: Props) {
  // An example page shows one report, so a first look isn't a choice between test pages.
  const [pages, setPages] = useState<ViewPage[] | null>(() => (example === null ? null : [example]));
  const [selected, setSelected] = useState(0);
  const [notes, setNotes] = useState<string[]>([]);
  const [status, setStatus] = useState("");
  // Counts the times files were opened; each one moves focus to the report.
  const [opened, setOpened] = useState(0);
  // One array for the viewer's life, emptied in place, so the cleanup below sees every URL.
  const objectUrls = useRef<string[]>([]);
  const reportHeading = useRef<HTMLHeadingElement>(null);

  // Move focus to the report once it has rendered, so keyboard and screen-reader users land on it.
  useEffect(() => {
    if (opened > 0) {
      reportHeading.current?.focus();
    }
  }, [opened]);

  // Decisions are kept per page; tell the store which pages are on show.
  useEffect(() => {
    showPages(pages === null ? [] : requestedUrls(pages));
  }, [pages]);

  // Free the screenshots' memory when the viewer goes away.
  useEffect(() => {
    const urls = objectUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  function show(next: ViewPage[], nextNotes: string[]) {
    setNotes(nextNotes);
    if (next.length === 0) {
      setPages(null);
      setStatus("No reports were opened.");
      return;
    }
    setPages(next);
    const firstReport = next.findIndex((p) => p.report !== null);
    setSelected(firstReport < 0 ? 0 : firstReport);
    setStatus(`Opened ${plural(next.length, "page", "pages")}.`);
    setOpened((count) => count + 1);
  }

  async function openFiles(files: InputFile[]) {
    const set = await buildSet(files);
    // A decisions file opened on its own applies to the reports already open.
    if (set.pages.length === 0 && (set.decisions !== null || set.decisionsProblem !== null) && pages !== null) {
      openDecisions(set.decisions, set.decisionsProblem, requestedUrls(pages));
      setNotes(set.notes);
      setStatus(
        set.decisions === null
          ? "The decisions file couldn't be used."
          : `Opened ${set.decisions.name}: ${set.decisions.decisions.length} decisions.`,
      );
      return;
    }
    objectUrls.current.forEach((url) => URL.revokeObjectURL(url));
    objectUrls.current.length = 0;
    const next = set.pages.map((page): ViewPage => {
      let imageUrl: string | null = null;
      if (page.screenshot !== null) {
        const type = page.screenshot.path.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
        imageUrl = URL.createObjectURL(new Blob([new Uint8Array(page.screenshot.data)], { type }));
        objectUrls.current.push(imageUrl);
      }
      let reflowImageUrl: string | null = null;
      if (page.reflowScreenshot !== null) {
        const type = page.reflowScreenshot.path.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg";
        reflowImageUrl = URL.createObjectURL(new Blob([new Uint8Array(page.reflowScreenshot.data)], { type }));
        objectUrls.current.push(reflowImageUrl);
      }
      return {
        key: page.key,
        report: page.report,
        imageUrl,
        reflowImageUrl,
        screenshotProblem: page.screenshotProblem,
        problem: page.problem,
        unscanned: page.unscanned,
      };
    });
    openDecisions(set.decisions, set.decisionsProblem, requestedUrls(next));
    show(next, set.notes);
  }

  async function openExample() {
    const { examplePages } = await import("@/lib/example");
    show(examplePages(), []);
  }

  // The filters, tab and open finding come from the address (lib/url-state.ts).
  const { view, fragment, changeView, hrefFor } = useViewState();

  // A link to a finding on another of the opened pages shows that page.
  const linkedPage =
    fragment === null || pages === null
      ? -1
      : pages.findIndex((p) => p.report !== null && findByAnchor(p.report, fragment) !== null);
  const shown = linkedPage >= 0 ? linkedPage : selected;
  const page = pages?.[shown] ?? null;

  function choosePage(index: number) {
    setSelected(index);
    // A finding left open from the last page would otherwise keep that page showing.
    if (linkedPage >= 0) replaceAddress(window.location.search, "");
  }

  // With a report showing, its title is the page's one h1 (ReportHeader), so the viewer's own
  // controls above it have no headings of their own: the h1 comes first in the heading order.
  return (
    <div className="viewer">
      {intro && <ExampleIntro />}
      <div className={`page page-wide viewer-top print-hidden${intro ? " viewer-top-example" : ""}`}>
        {page === null && (
          <h1 className="viewer-title">{example !== null ? "Example report" : "WCAG Checker report viewer"}</h1>
        )}
        {/* The example page shows only the examples; opening your own reports is /view/'s job. */}
        {example === null && (
          <OpenPanel
            compact={pages !== null}
            onFiles={openFiles}
            onExample={() => void openExample()}
            onError={(message) => show([], [message])}
          />
        )}

        <p role="status" className="visually-hidden">
          {status}
        </p>
        {notes.length > 0 && (
          <div className="notes" role={pages === null ? "alert" : undefined}>
            <p className="notes-title">About the files opened</p>
            <ul>
              {notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          </div>
        )}

        {pages !== null && pages.length > 1 && (
          <nav className="page-list" aria-labelledby="page-list-heading">
            <p id="page-list-heading" className="page-list-title">
              Pages ({pages.length})
            </p>
            <ol>
              {pages.map((p, index) => (
                <li key={p.key}>
                  <button
                    type="button"
                    aria-current={index === shown ? "true" : undefined}
                    onClick={() => choosePage(index)}
                  >
                    {pageLabel(p)}
                  </button>
                  {p.report !== null && <span className="page-url">{p.report.target.finalUrl}</span>}
                </li>
              ))}
            </ol>
          </nav>
        )}
      </div>

      {page !== null && (
        <ReportView
          key={page.key}
          page={page}
          headingRef={reportHeading}
          header={intro ? "compact" : "full"}
          view={view}
          onViewChange={changeView}
          hrefFor={hrefFor}
          fragment={fragment}
        />
      )}
    </div>
  );
}

/** The URL each scanned page was asked for: what decisions are recorded against. */
function requestedUrls(pages: ViewPage[]): string[] {
  return pages.flatMap((p) => (p.report === null ? [] : [p.report.target.requestedUrl]));
}
