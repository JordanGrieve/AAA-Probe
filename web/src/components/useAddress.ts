"use client";

// The page's address as React state: the query (filters, the active tab) and the fragment (the
// open finding). The address is the only copy of that state, so a shared link, Back and
// Forward, and a link to #finding-... all show the same thing. See lib/url-state.ts.
import { useMemo, useSyncExternalStore } from "react";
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
 * The report's view (tab, filters) and open finding, read from the address, and the function
 * that changes them. `keep` are query parameters that are not part of the view and must stay,
 * such as a hosted scan's id.
 */
export function useViewState(keep: readonly [string, string][] = []): {
  view: ViewState;
  fragment: string | null;
  changeView: (next: ViewState) => void;
} {
  const address = useAddress();
  const view = useMemo(() => parseViewState(address.search), [address.search]);
  return {
    view,
    fragment: fragmentOf(address.hash),
    changeView: (next) => replaceAddress(serializeViewState(next, keep), window.location.hash),
  };
}

/** Replaces the query and fragment without adding a history entry (filters change often). */
export function replaceAddress(search: string, hash: string): void {
  const url = `${window.location.pathname}${search}${hash}`;
  if (url !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
    window.history.replaceState(window.history.state, "", url);
    window.dispatchEvent(new Event(CHANGED));
  }
}
