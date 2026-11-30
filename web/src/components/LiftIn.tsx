"use client";

// Lifts the parts of a page marked data-lift a little way up into place, fading in, the first
// time each scrolls up into view (globals.css, "Lift-in"). Renders nothing.
//
// Never at the cost of reading or reaching them:
// - Only parts below the window as the page opens wait (data-lift-state="waiting"); what is in
//   view, or above it (a link opened part-way down), shows as it is.
// - A part coming into view from above is shown at once, already in its place. So is one that
//   takes focus, and every part when a link jumps to a place on the page: the browser scrolls to
//   where the part is drawn, and a rise after that would carry it under the sticky header
//   (2.4.11, 2.4.12).
// - With reduced motion nothing waits (2.3.3). Without JavaScript nothing is marked, and in
//   print the CSS shows a waiting part as it is.
import { useEffect } from "react";

/** The most parts that come into view together lift one after another; the rest with the last. */
const MOST_IN_TURN = 4;

/**
 * Whether a part coming into view lifts, given its top and the window's height: it does when it
 * comes up into the lower half of the window, as the page scrolls down to it. Coming down from
 * the top it is shown at once.
 */
export function liftsIn(top: number, windowHeight: number): boolean {
  return top > windowHeight / 2;
}

/** Whether a link goes to a place on the page it is on (the same address, with a #fragment). */
export function jumpsWithinPage(link: string, page: string): boolean {
  const to = new URL(link, page);
  const from = new URL(page);
  return to.hash !== "" && to.origin === from.origin && to.pathname === from.pathname && to.search === from.search;
}

export function LiftIn() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const waiting = new Set(
      Array.from(document.querySelectorAll<HTMLElement>("[data-lift]")).filter(
        (part) => part.getBoundingClientRect().top >= window.innerHeight,
      ),
    );
    if (waiting.size === 0) return;

    const show = (part: HTMLElement) => {
      waiting.delete(part);
      observer.unobserve(part);
      part.removeAttribute("data-lift-state");
      part.style.removeProperty("--lift-order");
    };
    const showAll = () => [...waiting].forEach(show);

    const observer = new IntersectionObserver((entries) => {
      let order = 0;
      for (const entry of entries) {
        const part = entry.target as HTMLElement;
        if (!entry.isIntersecting || !waiting.has(part)) continue;
        if (!liftsIn(entry.boundingClientRect.top, window.innerHeight)) {
          show(part);
          continue;
        }
        waiting.delete(part);
        observer.unobserve(part);
        part.style.setProperty("--lift-order", String(Math.min(order, MOST_IN_TURN - 1)));
        part.setAttribute("data-lift-state", "lifting");
        order += 1;
      }
    });

    const onFocus = (event: FocusEvent) => {
      const part = event.target instanceof Element ? event.target.closest<HTMLElement>("[data-lift]") : null;
      if (part !== null && waiting.has(part)) show(part);
    };
    // Before the browser (or Next.js's router) scrolls to the place: in the capture phase.
    const onClick = (event: MouseEvent) => {
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (link instanceof HTMLAnchorElement && jumpsWithinPage(link.href, window.location.href)) showAll();
    };

    for (const part of waiting) {
      part.setAttribute("data-lift-state", "waiting");
      observer.observe(part);
    }
    document.addEventListener("focusin", onFocus, true);
    document.addEventListener("click", onClick, true);
    window.addEventListener("hashchange", showAll);
    return () => {
      observer.disconnect();
      document.removeEventListener("focusin", onFocus, true);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("hashchange", showAll);
      document.querySelectorAll<HTMLElement>("[data-lift-state]").forEach((part) => {
        part.removeAttribute("data-lift-state");
        part.style.removeProperty("--lift-order");
      });
    };
  }, []);
  return null;
}
