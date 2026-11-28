"use client";

// The report's tabs: Overview, What to fix first, Failed, Needs a human, Not tested, Page
// structure, Keyboard, Narrow screen and Coverage, the findings counts beside them as small pills (counts, never a grade). Each tab is
// a view of its own with its own address (?tab=, lib/url-state.ts), so they are links in a
// navigation landmark, the one showing marked aria-current="page" (bolder, in the accent, with
// a bar under it: not colour alone). Each is a tab stop and works as any link does (opening one
// in a new tab too); a plain click shows the view in place, keeping focus on the link.
//
// The bar sticks under the site header while the report scrolls, where the window is wide and
// tall enough for that to leave most of it free; its height is kept in --tabs-now so a focused
// control or a linked heading is never left under it (2.4.11). On narrow windows its links wrap
// in two columns and it scrolls with the page, so nothing scrolls sideways at 320px (1.4.10).
// Not printed: the printout has every view, one after another.
import { useEffect, useRef, type MouseEvent } from "react";
import { REPORT_TABS, type ReportTab } from "@/lib/url-state";
import { Pill } from "./Ui";

export const TAB_LABELS: Record<ReportTab, string> = {
  overview: "Overview",
  "fix-first": "What to fix first",
  failed: "Failed",
  "needs-human": "Needs a human",
  "not-tested": "Not tested",
  structure: "Page structure",
  keyboard: "Keyboard",
  reflow: "Narrow screen",
  coverage: "Coverage",
};

interface Props {
  current: ReportTab;
  counts: Partial<Record<ReportTab, number>>;
  hrefFor: (tab: ReportTab) => string;
  onSelect: (tab: ReportTab) => void;
}

export function ReportTabs({ current, counts, hrefFor, onSelect }: Props) {
  const bar = useRef<HTMLElement>(null);

  // Keep --tabs-now, the bar's height, for the page's scroll padding (globals.css).
  useEffect(() => {
    const element = bar.current;
    if (element === null) return;
    const root = document.documentElement;
    const measure = () => root.style.setProperty("--tabs-now", `${element.offsetHeight}px`);
    const resized = new ResizeObserver(measure);
    measure();
    resized.observe(element);
    return () => {
      resized.disconnect();
      root.style.removeProperty("--tabs-now");
    };
  }, []);

  function follow(event: MouseEvent<HTMLAnchorElement>, tab: ReportTab) {
    // A new tab or window (modifier keys, middle click) follows the link as it is.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    onSelect(tab);
  }

  return (
    <nav ref={bar} className="report-tabs screen-only" aria-label="In this report" data-testid="report-tabs">
      <ul className="report-tabs-list page">
        {REPORT_TABS.map((tab) => {
          const count = counts[tab];
          return (
            <li key={tab}>
              <a
                className="report-tab"
                href={hrefFor(tab)}
                aria-current={tab === current ? "page" : undefined}
                data-tab={tab}
                onClick={(event) => follow(event, tab)}
              >
                <span className="report-tab-label" data-text={TAB_LABELS[tab]}>
                  {TAB_LABELS[tab]}
                </span>
                {count !== undefined && <Pill tone={count > 0 ? "accent" : "neutral"}>{count}</Pill>}
              </a>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
