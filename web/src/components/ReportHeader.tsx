"use client";

// The band across the top of a report (design D2): where the report came from, the page's title
// as the page's one h1, its address (with "Open" for a web address), the scan's details as
// pills, the buttons, and the report's notice; beside them, the report's own screenshot in a
// browser frame. It is the same on every tab and with a finding open, so changing tab never
// moves the page under it. Under a bundled example's introduction, which already has the
// page's h1 and a picture, it is CompactReportHeader instead: one line.
import type { ReactNode, RefObject } from "react";
import { frameLabel, isWebAddress, reportSource, reportTitle } from "@/lib/overview";
import type { Report } from "@/lib/report";
import { formatScanDate } from "@/lib/words";
import { CopyLinkButton } from "./CopyButton";
import { Button } from "./ui/Button";

interface Props {
  report: Report;
  pageKey: string;
  imageUrl: string | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  /** More buttons after Copy link and Save as PDF (a hosted scan's Download report and Scan again). */
  actions?: ReactNode;
}

export function ReportHeader({ report, pageKey, imageUrl, headingRef, actions }: Props) {
  const target = report.target;
  const c = report.conditions;
  const title = reportTitle(report);
  const shot = report.evidence !== null && imageUrl !== null;
  const classes = ["report-band", "band-white", "report-band-full", shot ? "has-shot" : "no-shot"];
  return (
    <header className={classes.join(" ")} data-testid="report-band">
      <div className="report-band-inner page" data-lift>
        <p className="band-source">{reportSource(pageKey)}</p>
        <h1 id="report-heading" ref={headingRef} tabIndex={-1} className="band-title">
          {title}
        </h1>
        <div className="band-address">
          <p className="address-box">
            {/* Wrapped when long, never cut, so all of it shows at any zoom (globals.css). */}
            <span className="address-text url">{target.finalUrl}</span>
            {isWebAddress(target.finalUrl) && (
              <a className="address-open" href={target.finalUrl}>
                Open<span className="visually-hidden"> the scanned page</span>
                <span className="address-arrow" aria-hidden="true">
                  {" ↗"}
                </span>
              </a>
            )}
          </p>
          {target.requestedUrl !== target.finalUrl && (
            <p className="address-redirect">
              Asked for <span className="url">{target.requestedUrl}</span> (the browser was redirected)
            </p>
          )}
        </div>
        <ul className="band-pills" aria-label="How it was scanned">
          <li>
            <time dateTime={target.scannedAt}>{formatScanDate(target.scannedAt)}</time>
          </li>
          <li>{c.browser}</li>
          <li>
            {c.viewportWidth}×{c.viewportHeight}
            <span className="visually-hidden"> CSS pixels</span>
          </li>
          <li>{c.colorScheme === "dark" ? "Dark" : "Light"} scheme</li>
          <li>WCAG Checker {report.tool.version}</li>
        </ul>
        <ReportActions>{actions}</ReportActions>
        <ReportNotice report={report} />
        {shot && (
          <figure className="band-shot">
            <div className="shot-bar" aria-hidden="true">
              <span className="shot-dot" />
              <span className="shot-dot" />
              <span className="shot-dot" />
              <span className="shot-host">{frameLabel(target.finalUrl)}</span>
            </div>
            {/* A plain img: the screenshot is a local file, an object URL or the scanner's own address. */}
            <img
              className="shot-image"
              src={imageUrl}
              alt={`Screenshot of ${title} taken by the scan: the top of the page, as WCAG Checker saw it.`}
            />
          </figure>
        )}
      </div>
    </header>
  );
}

/**
 * One line under the example's introduction (ExampleIntro), which already shows a picture and has
 * the page's h1: the title as an h2, when and how big, the buttons, and the notice under them.
 */
export function CompactReportHeader({ report, headingRef, actions }: Omit<Props, "imageUrl" | "pageKey">) {
  const target = report.target;
  const c = report.conditions;
  return (
    <header className="report-band band-white report-band-compact" data-testid="report-band">
      <div className="report-band-inner page" data-lift>
        <div className="band-line">
          <h2 id="report-heading" ref={headingRef} tabIndex={-1} className="band-title">
            {reportTitle(report)}
          </h2>
          <p className="band-facts">
            Scanned <time dateTime={target.scannedAt}>{formatScanDate(target.scannedAt)}</time> · {c.viewportWidth}×
            {c.viewportHeight}
            <span className="visually-hidden"> CSS pixels</span>
          </p>
          <ReportActions>{actions}</ReportActions>
        </div>
        <ReportNotice report={report} />
      </div>
    </header>
  );
}

/** The report's buttons: Copy link, Save as PDF, then any given. Not printed. */
function ReportActions({ children }: { children?: ReactNode }) {
  return (
    <div className="band-actions screen-only button-row">
      <CopyLinkButton />
      {/* The browser's print dialog, where "Save as PDF" is the destination; the print
          stylesheet lays the report out as a document. */}
      <Button onClick={() => window.print()}>Save as PDF</Button>
      {children}
    </div>
  );
}

/** The report's notice, a bold line. */
function ReportNotice({ report }: { report: Report }) {
  return <p className="band-notice report-notice">{report.notice}</p>;
}
