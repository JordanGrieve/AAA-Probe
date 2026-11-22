"use client";

// Slides the site header away while the page scrolls down and brings it back as soon as it
// scrolls up, by setting data-header="hidden" on <html> (the CSS does the sliding, and only
// where the header sticks). It always shows at the top of the page, while the mobile menu is
// open, and whenever focus is inside it. It also keeps --header-now, the header's measured
// height, which the page's scroll padding uses so a focused control is never left under it.
// Renders nothing.
import { useEffect } from "react";

/** How far (px) the page must move one way before the header follows: small jitters don't. */
export const SCROLL_SLACK = 6;

/** Whether the header should be hidden, given the scroll before and now. Null: leave it as it is. */
export function headerHidden(previous: number, now: number, headerHeight: number): boolean | null {
  if (now <= headerHeight) return false;
  if (now - previous > SCROLL_SLACK) return true;
  if (previous - now > SCROLL_SLACK) return false;
  return null;
}

export function HeaderScroll() {
  useEffect(() => {
    const header = document.querySelector<HTMLElement>(".site-header");
    if (header === null) return;
    const root = document.documentElement;
    let last = window.scrollY;
    let frame = 0;

    const show = () => root.removeAttribute("data-header");
    const measure = () => root.style.setProperty("--header-now", `${header.offsetHeight}px`);
    const menuOpen = () => header.querySelector("[data-open]") !== null;

    const update = () => {
      frame = 0;
      const now = window.scrollY;
      const hidden = headerHidden(last, now, header.offsetHeight);
      if (hidden === null) return;
      last = now;
      if (hidden && !menuOpen() && !header.contains(document.activeElement)) root.setAttribute("data-header", "hidden");
      else show();
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    const resized = new ResizeObserver(measure);

    measure();
    resized.observe(header);
    window.addEventListener("scroll", onScroll, { passive: true });
    header.addEventListener("focusin", show);
    return () => {
      window.removeEventListener("scroll", onScroll);
      header.removeEventListener("focusin", show);
      resized.disconnect();
      if (frame !== 0) cancelAnimationFrame(frame);
      show();
    };
  }, []);
  return null;
}
