"use client";

// Whether the page's JavaScript has taken over. A control that only works with it (the menu's
// button, the questions' buttons) shows its content as it is until then, so nothing is out of
// reach without it.
import { useSyncExternalStore } from "react";

const noSubscribe = () => () => {};

/** False in the HTML the server wrote, true once the page's JavaScript has taken over. */
export function useHydrated(): boolean {
  return useSyncExternalStore(
    noSubscribe,
    () => true,
    () => false,
  );
}
