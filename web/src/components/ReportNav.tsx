"use client";

// The report's own navigation: its parts, with how many findings each holds, and where to go
// next. A sidebar on wide windows (sticky, so it stays in reach); on narrow ones the same links
// wrap above the report, so nothing scrolls sideways at 320px (WCAG 1.4.10). The counts are
// counts, never a grade. Links to Failed, Needs a human and Not tested also choose that tab.
// The link for the part of the report on screen is marked (aria-current="location"); in the
// findings, that is the open tab's link.
import Link from "next/link";
import { useEffect, useState } from "react";
import { NO_FILTERS, tabCounts, type Tab } from "@/lib/findings";
import { VIEWER_PATH } from "@/lib/links";
import { SECTIONS, sectionOnScreen } from "@/lib/sections";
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

function useSectionOnScreen(): string {
  const [current, setCurrent] = useState<string>(SECTIONS[0]);
  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const tops = SECTIONS.flatMap((id) => {
        const heading = document.getElementById(id);
        return heading === null ? [] : [{ id, top: heading.getBoundingClientRect().top }];
      });
      const root = document.documentElement;
      const atBottom = window.innerHeight + window.scrollY >= root.scrollHeight - 2;
      setCurrent(sectionOnScreen(tops, window.innerHeight, atBottom));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, []);
  return current;
}

export function ReportNav({ report, view, onViewChange }: Props) {
  const onScreen = useSectionOnScreen();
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
              aria-current={
                item.href === `#${onScreen}` && (item.tab === undefined || item.tab === view.tab) ? "location" : undefined
              }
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
