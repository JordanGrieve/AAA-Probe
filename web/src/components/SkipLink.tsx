"use client";

// The skip link, the first thing Tab reaches on every page (2.4.1). It takes focus past the
// header to the page's heading, the h1 in main: a screen reader then reads that heading, where
// focus on main itself made NVDA read the whole of main (web/SCREEN-READER.md). The next Tab
// goes on from the heading; nothing in main before it takes focus (tests/e2e/skip-link.spec.ts).
// Before the script runs, or on a page with no h1, the link does what its address says: focus
// goes to main, which takes it (tabIndex -1 in layout.tsx).
import type { MouseEvent } from "react";

export function SkipLink() {
  return (
    <a className="skip-link" href="#main" onClick={toHeading}>
      Skip to main content
    </a>
  );
}

function toHeading(event: MouseEvent<HTMLAnchorElement>) {
  // A click meant to open the link elsewhere (a new tab or window) is left alone.
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const heading = document.querySelector<HTMLElement>("main h1");
  if (heading === null) return;
  if (!heading.hasAttribute("tabindex")) heading.setAttribute("tabindex", "-1");
  heading.focus();
  // Focus can fail (a report still hidden while its view is drawn): main then takes it instead.
  if (document.activeElement === heading) event.preventDefault();
}
