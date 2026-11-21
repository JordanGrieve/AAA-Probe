"use client";

// The decisions the viewer knows about, shared by every component that shows or changes them:
// the decisions file opened with the reports, plus the changes made in this browser. Changes
// are kept in localStorage, per page URL, until the person downloads the file, so closing the
// tab doesn't lose them. Nothing is sent anywhere.
import { useSyncExternalStore } from "react";
import { type Decision, type Edits, loadEdits, merge, saveEdits } from "./decisions";

export interface DecisionState {
  /** The decisions file opened with the reports, if one was. */
  file: { name: string; decisions: Decision[] } | null;
  /** Why the opened decisions file couldn't be used, if it couldn't. */
  fileProblem: string | null;
  /** This browser's changes, by page URL. */
  edits: Record<string, Edits>;
  /** The pages currently open: the download covers their changes, plus everything in the file. */
  pages: string[];
  /** The file's decisions with this browser's changes for the open pages applied. */
  merged: Decision[];
}

const EMPTY: DecisionState = { file: null, fileProblem: null, edits: {}, pages: [], merged: [] };

let state: DecisionState = EMPTY;
let loaded = false;
const listeners = new Set<() => void>();

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.localStorage;
  } catch {
    // Storage can be switched off; decisions then last until the tab closes.
    return null;
  }
}

function set(next: Omit<DecisionState, "merged">) {
  const openEdits: Record<string, Edits> = {};
  for (const page of next.pages) {
    const edits = next.edits[page];
    if (edits !== undefined) openEdits[page] = edits;
  }
  state = { ...next, merged: merge(next.file?.decisions ?? [], openEdits) };
  listeners.forEach((listener) => listener());
}

function ensureLoaded() {
  if (loaded) return;
  loaded = true;
  const store = storage();
  if (store !== null) {
    state = { ...state, edits: loadEdits(store) };
    set(state);
  }
}

function subscribe(listener: () => void): () => void {
  ensureLoaded();
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current decisions; on the server (the static build) always empty. */
export function useDecisionState(): DecisionState {
  return useSyncExternalStore(
    subscribe,
    () => state,
    () => EMPTY,
  );
}

/** A new set of reports was opened: the decisions file among them (or none), and their pages. */
export function openDecisions(
  file: { name: string; decisions: Decision[] } | null,
  fileProblem: string | null,
  pages: string[],
) {
  ensureLoaded();
  set({ ...state, file, fileProblem, pages });
}

/** The pages on show changed without new files, as when the example opens. */
export function showPages(pages: string[]) {
  ensureLoaded();
  set({ ...state, pages });
}

/** Records (or replaces) a decision, and keeps it in this browser. */
export function recordDecision(decision: Decision) {
  changePage(decision.page, (edits) => ({ ...edits, [decision.key]: decision }));
}

/** Removes the decision on a finding, including one that came from the opened file. */
export function removeDecision(page: string, key: string) {
  const inFile = state.file?.decisions.some((d) => d.page === page && d.key === key) ?? false;
  changePage(page, (edits) => {
    const next = { ...edits };
    if (inFile) next[key] = null;
    else delete next[key];
    return next;
  });
}

/** Forgets this browser's changes for the open pages, as after downloading them. */
export function forgetEdits() {
  const store = storage();
  const edits = { ...state.edits };
  for (const page of state.pages) {
    delete edits[page];
    if (store !== null) saveEdits(store, page, {});
  }
  set({ ...state, edits });
}

/** How many of this browser's changes the download would carry for the open pages. */
export function pendingCount(current: DecisionState): number {
  return current.pages.reduce((sum, page) => sum + Object.keys(current.edits[page] ?? {}).length, 0);
}

function changePage(page: string, change: (edits: Edits) => Edits) {
  ensureLoaded();
  const edits = change(state.edits[page] ?? {});
  const store = storage();
  if (store !== null) saveEdits(store, page, edits);
  set({ ...state, edits: { ...state.edits, [page]: edits } });
}
