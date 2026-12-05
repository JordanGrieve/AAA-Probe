"use client";

// A link to another view of the same report (?tab=, filters): the counts on the Keyboard, Narrow
// screen and Page structure tabs. A plain click shows the view in place, as the report's tabs do,
// rather than loading the page again, which would fetch a hosted report again and leave focus at
// the top of the page. Opening it in a new tab or window still follows its address.
import type { MouseEvent, ReactNode } from "react";
import { isPlainClick } from "@/lib/links";

/** Another view of the report: its address, and how to show it here (ReportView's viewTarget). */
export interface ViewTarget {
  href: string;
  open: () => void;
}

export function ViewLink({ to, className, children }: { to: ViewTarget; className?: string; children: ReactNode }) {
  function follow(event: MouseEvent<HTMLAnchorElement>) {
    if (!isPlainClick(event)) return;
    event.preventDefault();
    to.open();
  }
  return (
    <a className={className} href={to.href} onClick={follow}>
      {children}
    </a>
  );
}
