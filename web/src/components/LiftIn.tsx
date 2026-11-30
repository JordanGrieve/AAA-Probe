"use client";

// Lifts the parts of every page marked data-lift a little way up into place, fading in
// (globals.css, "Lift-in"). As a page opens, CSS alone rises what is in view. This lifts each
// part below the window the first time it scrolls up into view. Rendered once, in the layout,
// and run again for each page. Renders nothing.
//
// Never at the cost of reading or reaching a part:
// - Only parts below the window as the page opens wait (data-lift-state="waiting").
// - A part coming into view from above is shown at once, already in its place (shown). So is one
//   that takes focus, and every part (and every rise still running) when a link jumps to a place
//   on the page or the page opens at one: the browser scrolls to where a part is drawn, and a
//   rise after that would carry it under the sticky header (2.4.11, 2.4.12).
// - With reduced motion nothing waits (2.3.3). Without JavaScript nothing is marked, and in
//   print the CSS shows a waiting part as it is.
import { usePathname } from "next/navigation";
import { useLayoutEffect } from "react";

/** The most parts that come into view together lift one after another; the rest with the last. */
const MOST_IN_TURN = 4;

/**
 * The script layout.tsx runs before anything is drawn: opened at a place part-way down (an
 * address with a #), nothing rises as the page opens. It can't wait for React: by then the
 * browser has scrolled to the place.
 */
export const JUMPED_SCRIPT = 'if(location.hash.length>1)document.documentElement.setAttribute("data-jumped","")';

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

/** Puts a part in its place at once: any rise or lift it has running ends now. */
function settle(part: Element) {
  for (const animation of part.getAnimations()) animation.finish();
}

export function LiftIn() {
  const pathname = usePathname();

  // A layout effect, so it runs before Next.js scrolls to a #place on the page it has opened.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const parts = Array.from(document.querySelectorAll<HTMLElement>("[data-lift]"));
    // Opened at a place part-way down: everything in its place now, and nothing waits, as the
    // browser or Next.js is about to scroll there (or has).
    if (window.location.hash.length > 1) {
      parts.forEach(settle);
      return () => root.removeAttribute("data-jumped");
    }
    const waiting = new Set(parts.filter((part) => part.getBoundingClientRect().top >= window.innerHeight));

    const show = (part: HTMLElement) => {
      waiting.delete(part);
      observer.unobserve(part);
      part.setAttribute("data-lift-state", "shown");
      part.style.removeProperty("--lift-order");
    };
    const showAll = () => {
      [...waiting].forEach(show);
      document.querySelectorAll("[data-lift]").forEach(settle);
    };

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
      if (part === null) return;
      if (waiting.has(part)) show(part);
      settle(part);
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
      // The next page rises as it opens, wherever this one was opened.
      root.removeAttribute("data-jumped");
      document.querySelectorAll<HTMLElement>("[data-lift-state]").forEach((part) => {
        part.removeAttribute("data-lift-state");
        part.style.removeProperty("--lift-order");
      });
    };
  }, [pathname]);
  return null;
}
