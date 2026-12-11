"use client";

// One group of the footer's links. On a wide window its title is a plain heading; on a phone the
// title is a button that shows or hides the links (a disclosure), shut to start with. CSS alone
// picks which (globals.css), so the built page is right before React starts and nothing shifts.
// Without JavaScript the links always show, so nothing is out of reach without it.
//
// Crossing that width (a turned phone, zoom) never hides what has focus: a focused link keeps its
// group open, and a focused button hands focus to its group's first link as it goes.
import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export function FooterGroup({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  const [open, setOpen] = useState(false);
  // Set once the button is used: from then on the links slide, as an accordion's do (globals.css).
  const [used, setUsed] = useState(false);
  const links = useRef<HTMLUListElement>(null);

  useEffect(() => {
    const list = links.current;
    const onFocusIn = () => setOpen(true);
    list?.addEventListener("focusin", onFocusIn);
    return () => list?.removeEventListener("focusin", onFocusIn);
  }, []);

  return (
    <div className={used ? "footer-group accordion-moving" : "footer-group"} data-open={open ? "" : undefined}>
      <h2 className="eyebrow eyebrow-muted eyebrow-small footer-group-title" id={`${id}-title`}>
        <span className="footer-group-words">{title}</span>
        <button
          type="button"
          className="accordion-button footer-group-button"
          aria-expanded={open}
          aria-controls={`${id}-links`}
          onClick={() => {
            setUsed(true);
            setOpen((was) => !was);
          }}
          onBlur={(event) => {
            // Not focus moving on: the button itself has gone (the window widened).
            if (event.currentTarget.getClientRects().length === 0) links.current?.querySelector("a")?.focus();
          }}
        >
          {title}
        </button>
      </h2>
      <ul ref={links} id={`${id}-links`} aria-labelledby={`${id}-title`}>
        {children}
      </ul>
    </div>
  );
}
