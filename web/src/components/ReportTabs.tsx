"use client";

// The report's tab bar: Overview, What to fix first, Failed, Needs a human and Not tested (the
// results), then Page structure, Keyboard, Narrow screen and Coverage (the page checks), each
// count beside its name as a plain number (how many, never a grade). Each tab is a view of its
// own with its own address (?tab=, lib/url-state.ts), so they are links in a navigation landmark,
// the one showing marked aria-current="page" (bolder, and cut out of the black bar in the page's
// own colour: not colour alone). Each works as any link does (opening one in a new tab too); a
// plain click shows the view in place.
//
// One set of links, laid out by CSS alone (globals.css), so the built page is right before React
// starts and nothing shifts:
// - Phone (below 48rem): one button across the bar, naming the section showing, opens all nine.
// - Tablet (below 80rem): the results in a row, and a "More" button opens the page checks.
// - From 80rem, or without JavaScript: all nine, no buttons.
// Both buttons share one open state, as only one ever shows. Open, a list lies over the report.
// Escape, choosing a section, a click outside, focus leaving the bar and crossing a breakpoint
// close it; focus never stays on something that closing hides.
//
// The bar sticks under the site header while the report scrolls, where the window is tall enough
// for that to leave most of it free; its height is kept in --tabs-now so a focused control or a
// linked heading is never left under it (2.4.11). Not printed: the printout has every view.
import { Pause } from "./ui/Pause";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { flushSync } from "react-dom";
import { isPlainClick } from "@/lib/links";
import { CHECK_TABS, RESULT_TABS, type ReportTab } from "@/lib/url-state";
import { SECTIONS_NAV, TAB_LABELS } from "@/lib/words";

interface Props {
  current: ReportTab;
  counts: Partial<Record<ReportTab, number>>;
  hrefFor: (tab: ReportTab) => string;
  onSelect: (tab: ReportTab) => void;
}

/** Where the bar changes layout: the same widths as in globals.css. */
const BREAKPOINTS = ["(width >= 48rem)", "(width >= 80rem)"];

const isCheck = (tab: ReportTab) => CHECK_TABS.includes(tab);
const isShown = (element: Element | null): element is HTMLElement =>
  element !== null && element.getClientRects().length > 0;

export function ReportTabs({ current, counts, hrefFor, onSelect }: Props) {
  const [open, setOpen] = useState(false);
  // Set once a button is used: from then on the list rolls open and shut (globals.css). Not across
  // a breakpoint, where a list still rolling up would hold focus it is about to hide.
  const [moving, setMoving] = useState(false);
  const bar = useRef<HTMLElement>(null);
  const sections = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const checks = useRef<HTMLUListElement>(null);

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

  // Crossing a breakpoint closes the list. The layout has already changed, so focus may be on
  // something it hides: move it to what took its place.
  useEffect(() => {
    const element = bar.current;
    if (element === null) return;
    // What has focus in the bar. Kept when it goes because the new layout hides it, which a
    // browser can do before it says the breakpoint was crossed.
    let focused: Element | null = null;
    const onFocusIn = (event: FocusEvent) => {
      focused = event.target as Element;
    };
    const onFocusOut = (event: FocusEvent) => {
      if (event.relatedTarget !== null || isShown(event.target as Element)) focused = null;
    };
    const crossed = () => {
      flushSync(() => {
        setMoving(false);
        setOpen(false);
      });
      if (focused === null || isShown(focused)) return;
      const inChecks = focused === more.current || checks.current?.contains(focused) === true;
      const page = (within: Element | null) => within?.querySelector<HTMLElement>('[aria-current="page"]') ?? null;
      const choices = [
        sections.current,
        inChecks ? more.current : null,
        inChecks ? (page(checks.current) ?? checks.current?.querySelector("a") ?? null) : null,
        page(bar.current),
        // The section showing is a page check, behind More.
        more.current,
      ];
      choices.find(isShown)?.focus({ preventScroll: true });
    };
    const queries = BREAKPOINTS.map((query) => window.matchMedia(query));
    for (const query of queries) query.addEventListener("change", crossed);
    element.addEventListener("focusin", onFocusIn);
    element.addEventListener("focusout", onFocusOut);
    return () => {
      element.removeEventListener("focusin", onFocusIn);
      element.removeEventListener("focusout", onFocusOut);
      for (const query of queries) query.removeEventListener("change", crossed);
    };
  }, []);

  useEffect(() => {
    const element = bar.current;
    if (!open || element === null) return;
    // How far down the window the bar ends: the open list takes the rest, at most (globals.css).
    const place = () => element.style.setProperty("--tabs-end", `${element.getBoundingClientRect().bottom}px`);
    place();
    // A list that would have to scroll gets more of the window first: the page scrolls until the
    // bar is where it sticks.
    const list = isShown(sections.current) ? panel.current : checks.current;
    const hidden = list === null ? 0 : list.scrollHeight - list.clientHeight;
    const sticksAt = Number.parseFloat(getComputedStyle(element).top) || 0;
    const room = Math.max(0, element.getBoundingClientRect().top - sticksAt);
    if (hidden > 0 && room > 0) window.scrollBy({ top: Math.min(hidden, room), behavior: "instant" });
    place();

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      [sections.current, more.current].find(isShown)?.focus({ preventScroll: true });
    };
    const onClick = (event: Event) => {
      if (event.target instanceof Node && !element.contains(event.target)) setOpen(false);
    };
    const onFocusOut = (event: FocusEvent) => {
      // Nothing named: the window lost focus, or the click was on nothing focusable (onClick's job).
      if (event.relatedTarget instanceof Node && !element.contains(event.relatedTarget)) setOpen(false);
    };
    element.addEventListener("focusout", onFocusOut);
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    window.addEventListener("scroll", place, { passive: true });
    window.addEventListener("resize", place);
    // The bar slides up and down with the site header.
    element.addEventListener("transitionend", place);
    return () => {
      element.removeEventListener("focusout", onFocusOut);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      window.removeEventListener("scroll", place);
      window.removeEventListener("resize", place);
      element.removeEventListener("transitionend", place);
    };
  }, [open]);

  function follow(event: MouseEvent<HTMLAnchorElement>, tab: ReportTab) {
    // A new tab or window (modifier keys, middle click) follows the link as it is.
    if (!isPlainClick(event)) return;
    event.preventDefault();
    // A link that closing hides hands focus to the button that opened its list; one that stays keeps it.
    if (isShown(sections.current)) sections.current.focus({ preventScroll: true });
    else if (isCheck(tab) && isShown(more.current)) more.current.focus({ preventScroll: true });
    setOpen(false);
    onSelect(tab);
  }

  const toggle = () => {
    setMoving(true);
    setOpen((was) => !was);
  };

  const link = (tab: ReportTab) => (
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
        <Count of={counts[tab]} />
      </a>
    </li>
  );

  return (
    <nav
      ref={bar}
      className="report-tabs screen-only"
      aria-label="In this report"
      data-testid="report-tabs"
      data-open={open ? "" : undefined}
      data-moving={moving ? "" : undefined}
    >
      <button
        ref={sections}
        type="button"
        className="report-tab report-tabs-sections"
        aria-expanded={open}
        aria-controls="report-tabs-panel"
        onClick={toggle}
      >
        <span className="visually-hidden">{SECTIONS_NAV.showing} </span>
        <span className="report-tab-label" data-text={TAB_LABELS[current]}>
          {TAB_LABELS[current]}
        </span>{" "}
        <Count of={counts[current]} />{" "}
        <span className="report-tabs-action">
          {open ? SECTIONS_NAV.close : SECTIONS_NAV.sections}
          <Triangle />
        </span>
      </button>
      <div ref={panel} className="report-tabs-panel" id="report-tabs-panel">
        <ul className="report-tabs-list">{RESULT_TABS.map(link)}</ul>
        <button
          ref={more}
          type="button"
          className="report-tab report-tabs-more"
          aria-expanded={open}
          aria-controls="report-tabs-checks"
          data-current={isCheck(current) ? "" : undefined}
          onClick={toggle}
        >
          {/* Holds its heavy width, as a link's label does, for when it is marked. */}
          <span className="report-tab-label" data-text={SECTIONS_NAV.more}>
            {SECTIONS_NAV.more}
          </span>{" "}
          {isCheck(current) && (
            <span className="visually-hidden">
              ({SECTIONS_NAV.showing.toLowerCase()} {TAB_LABELS[current]})
            </span>
          )}{" "}
          <Triangle />
        </button>
        <ul ref={checks} className="report-tabs-list report-tabs-checks" id="report-tabs-checks">
          {CHECK_TABS.map(link)}
        </ul>
      </div>
    </nav>
  );
}

/** How many a section holds, where it counts anything: how many, never a grade. */
function Count({ of }: { of: number | undefined }) {
  return of === undefined ? null : (
    <>
      <Pause />
      <span className="report-tab-count">{of}</span>
    </>
  );
}

/** Points down, and up when the list is open (globals.css). The button's aria-expanded says it. */
function Triangle() {
  return (
    <svg className="report-tabs-triangle" viewBox="0 0 10 6" aria-hidden="true">
      <path d="M0 0h10L5 6z" />
    </svg>
  );
}
