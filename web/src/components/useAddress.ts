"use client";

// The page's address as React state: the query (the report's tab, the filters) and the fragment
// (the open finding). The address is the only copy of that state, so a shared link, Back and
// Forward, and a link to #finding-... all show the same thing. See lib/url-state.ts.
import { useCallback, useLayoutEffect, useMemo, useSyncExternalStore } from "react";
import { fragmentOf, parseViewState, serializeViewState, type ViewState } from "@/lib/url-state";

const CHANGED = "probe:address-changed";

function subscribe(onChange: () => void): () => void {
  window.addEventListener("hashchange", onChange);
  window.addEventListener("popstate", onChange);
  window.addEventListener(CHANGED, onChange);
  return () => {
    window.removeEventListener("hashchange", onChange);
    window.removeEventListener("popstate", onChange);
    window.removeEventListener(CHANGED, onChange);
  };
}

// One string, so React can compare snapshots; split again below. A newline can't appear in either part.
const snapshot = () => `${window.location.search}\n${window.location.hash}`;
// The build renders the page with no query or fragment; the browser's address takes over once it runs.
const serverSnapshot = () => "\n";

export function useAddress(): { search: string; hash: string } {
  const value = useSyncExternalStore(subscribe, snapshot, serverSnapshot);
  const [search = "", hash = ""] = value.split("\n");
  return { search, hash };
}

/**
 * Changes the view. `fragment` is the address's new fragment without its #: left out, the
 * fragment stays as it is; null, it goes (an open finding closes).
 */
export type ViewChange = (next: ViewState, fragment?: string | null) => void;

/**
 * The report's view (tab, filters) and open finding, read from the address, the function that
 * changes them, and one that writes a link to a view. `keep` are query parameters that are not
 * part of the view and must stay, such as a hosted scan's id.
 */
export function useViewState(keep: readonly [string, string][] = KEEP_NOTHING): {
  view: ViewState;
  fragment: string | null;
  changeView: ViewChange;
  hrefFor: (next: ViewState) => string;
} {
  const address = useAddress();
  const view = useMemo(() => parseViewState(address.search), [address.search]);
  // Once what is drawn is the view the address names (not the built page's, with no address),
  // show it: before the paint, so it appears in place and nothing moves (app/layout.tsx).
  useLayoutEffect(() => {
    if (`${address.search}\n${address.hash}` === snapshot()) {
      document.documentElement.removeAttribute("data-view-pending");
    }
  }, [address.search, address.hash]);
  // The same functions from one render to the next (while `keep` is the same array: memoise it),
  // so effects and children that depend on them don't run again for nothing.
  const changeView = useCallback<ViewChange>(
    (next, fragment) =>
      replaceAddress(
        serializeViewState(next, keep),
        fragment === undefined ? window.location.hash : fragment === null ? "" : `#${fragment}`,
      ),
    [keep],
  );
  // A query on its own links to this same page; "./" is this page with no query at all.
  const hrefFor = useCallback((next: ViewState) => serializeViewState(next, keep) || "./", [keep]);
  return { view, fragment: fragmentOf(address.hash), changeView, hrefFor };
}

/** No query parameters to keep: one array for every render, so the callbacks above stay the same. */
const KEEP_NOTHING: readonly [string, string][] = [];

/** Replaces the query and fragment without adding a history entry (filters change often). */
export function replaceAddress(search: string, hash: string): void {
  const url = `${window.location.pathname}${search}${hash}`;
  if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(CHANGED));
  }
}
