"use client";

// One group of the footer's links. On a wide window its title is a plain heading; on a phone the
// title is a button that shows or hides the links (a disclosure), shut to start with. CSS alone
// picks which (globals.css), so the built page is right before React starts and nothing shifts.
// Without JavaScript the links always show, so nothing is out of reach without it.
import { useId, useState, type ReactNode } from "react";

export function FooterGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  return (
    <div className="footer-group" data-open={open ? "" : undefined}>
      <h2 className="eyebrow eyebrow-muted eyebrow-small footer-group-title" id={`${id}-title`}>
        <span className="footer-group-words">{title}</span>
        <button
          type="button"
          className="accordion-button footer-group-button"
          aria-expanded={open}
          aria-controls={`${id}-links`}
          onClick={() => setOpen((was) => !was)}
        >
          {title}
        </button>
      </h2>
      <ul id={`${id}-links`} aria-labelledby={`${id}-title`}>
        {children}
      </ul>
    </div>
  );
}
