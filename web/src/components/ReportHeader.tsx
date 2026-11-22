"use client";

// The band across the top of a report (design D2): where the report came from, the page's title
// as the page's one h1, its address (with "Open" for a web address), the scan's details as
// pills, the buttons, and the report's notice; beside them, the report's own screenshot in a
// browser frame. On every tab but the overview, and with a finding open, it folds to one row
// (`compact`): a small screenshot, the title, the address and the buttons, with the notice
// still under them. Printing always gives the whole band, whatever the tab.
import type { ReactNode, RefObject } from "react";
import { frameLabel, isWebAddress, reportSource } from "@/lib/overview";
import type { Report } from "@/lib/report";
import { formatScanDate } from "@/lib/words";
import { CopyLinkButton } from "./CopyButton";

interface Props {
  report: Report;
  pageKey: string;
  imageUrl: string | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  compact: boolean;
  /** More buttons after Copy link and Print (a hosted scan's Scan again). */
  actions?: ReactNode;
}

export function ReportHeader({ report, pageKey, imageUrl, headingRef, compact, actions }: Props) {
  const target = report.target;
  const c = report.conditions;
  const title = target.title.trim() === "" ? target.finalUrl : target.title.trim();
  // A link to this view opens the same report only for the bundled examples and hosted scans;
  // a report opened from a file lives in this tab alone.
  const shareable = pageKey.startsWith("example/") || pageKey.startsWith("scan/");
  const shot = report.evidence !== null && imageUrl !== null;
  const classes = ["report-band", compact ? "report-band-compact" : "report-band-full", shot ? "has-shot" : "no-shot"];
  return (
    <header className={classes.join(" ")} data-testid="report-band">
      <div className="report-band-inner page">
        <p className="band-source">{reportSource(pageKey)}</p>
        <h1 id="report-heading" ref={headingRef} tabIndex={-1} className="band-title">
          {title}
        </h1>
        <div className="band-address">
          <p className="address-box">
            {/* Cut with an ellipsis when long; the whole address is still the text (and in the overview's
                "How the page was scanned"), so screen readers, copying and printing get all of it. */}
            <span className="address-text url" title={target.finalUrl}>
              {target.finalUrl}
            </span>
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
          <li>Probe {report.tool.version}</li>
        </ul>
        <div className="band-actions screen-only button-row">
          {shareable && <CopyLinkButton />}
          <button type="button" className="button" onClick={() => window.print()}>
            Print or save as PDF
          </button>
          {actions}
        </div>
        <p className="band-notice report-notice">
          <InfoIcon />
          {report.notice}
        </p>
        {shot && (
          <figure className="band-shot">
            <div className="shot-bar" aria-hidden="true">
              <span className="shot-dot" />
              <span className="shot-dot" />
              <span className="shot-dot" />
              <span className="shot-host">{frameLabel(target.finalUrl)}</span>
            </div>
            {/* A plain img: the screenshot is a local file, an object URL or the scanner's own address. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              className="shot-image"
              src={imageUrl}
              alt={`Screenshot of ${title} taken by the scan: the top of the page, as Probe saw it.`}
            />
          </figure>
        )}
      </div>
    </header>
  );
}

/** An "i" in a ring, drawn rather than written, so it is no part of the notice's text. */
function InfoIcon() {
  return (
    <svg className="info-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" />
      <circle cx="12" cy="7.5" r="1.5" fill="currentColor" />
      <rect x="10.75" y="10.5" width="2.5" height="7.5" rx="1" fill="currentColor" />
    </svg>
  );
}
