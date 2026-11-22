"use client";

// The report's own navigation: its parts, with how many findings each holds, and where to go
// next. A sidebar on wide windows (sticky, so it stays in reach); on narrow ones the same links
// wrap above the report, so nothing scrolls sideways at 320px (WCAG 1.4.10). The counts are
// counts, never a grade. Links to Failed, Needs a human and Not tested also choose that tab.
import Link from "next/link";
import { NO_FILTERS, tabCounts, type Tab } from "@/lib/findings";
import { VIEWER_PATH } from "@/lib/links";
import type { Report } from "@/lib/report";
import type { ViewState } from "@/lib/url-state";
import { Pill } from "./Ui";

interface Props {
  report: Report;
  view: ViewState;
  onViewChange: (next: ViewState) => void;
}

interface Item {
  href: string;
  label: string;
  count?: number;
  tab?: Tab;
}

export function ReportNav({ report, view, onViewChange }: Props) {
  const totals = tabCounts(report, NO_FILTERS);
  const items: Item[] = [
    { href: "#report-heading", label: "Overview" },
    { href: "#fix-first-heading", label: "What to fix first", count: report.fixGroups.length },
    { href: "#findings-heading", label: "Failed", count: totals.failed.total, tab: "failed" },
    { href: "#findings-heading", label: "Needs a human", count: totals["needs-human"].total, tab: "needs-human" },
    { href: "#findings-heading", label: "Not tested", count: totals["not-tested"].total, tab: "not-tested" },
    { href: "#coverage-heading", label: "Coverage" },
  ];
  return (
    <nav className="report-side screen-only" aria-label="In this report">
      <p className="side-group" id="side-this-report">
        This report
      </p>
      <ul className="side-list" aria-labelledby="side-this-report">
        {items.map((item) => (
          <li key={item.label}>
            <a
              className="side-link"
              href={item.href}
              aria-current={item.tab !== undefined && item.tab === view.tab ? "true" : undefined}
              onClick={() => {
                // Choose the tab first; the browser then follows the link to the findings.
                if (item.tab !== undefined && item.tab !== view.tab) onViewChange({ ...view, tab: item.tab });
              }}
            >
              <span>{item.label}</span>
              {item.count !== undefined && <Pill tone={item.count > 0 ? "accent" : "neutral"}>{item.count}</Pill>}
            </a>
          </li>
        ))}
      </ul>
      <p className="side-group" id="side-probe">
        Probe
      </p>
      <ul className="side-list" aria-labelledby="side-probe">
        <li>
          <Link className="side-link" href="/">
            Scan another page
          </Link>
        </li>
        <li>
          <Link className="side-link" href={VIEWER_PATH}>
            Open a report file
          </Link>
        </li>
      </ul>
    </nav>
  );
}
