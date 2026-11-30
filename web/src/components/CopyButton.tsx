"use client";

import { useEffect, useState } from "react";
import { Button, type ButtonSize } from "./ui/Button";

type CopyState = "idle" | "copied" | "failed";

function useCopy(): [CopyState, (text: string) => void] {
  const [state, setState] = useState<CopyState>("idle");
  function copy(text: string) {
    // Empty the status first, so a second copy puts "Copied." in again and is announced again
    // (a live region speaks when its text changes, not when it is set to the same words).
    setState("idle");
    if (navigator.clipboard === undefined) {
      setState("failed");
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => setState("copied"),
      () => setState("failed"),
    );
  }
  return [state, copy];
}

function CopyStatus({ state }: { state: CopyState }) {
  return (
    <span role="status" className="copy-status">
      {state === "copied" ? "Copied." : state === "failed" ? "Couldn't copy: select the text and copy it by hand." : ""}
    </span>
  );
}

/** Copies `text` to the clipboard and says whether it worked. */
export function CopyButton({
  text,
  label,
  context,
  size = "small",
}: {
  text: string;
  label: string;
  context: string;
  size?: ButtonSize;
}) {
  const [state, copy] = useCopy();
  return (
    <span className="copy">
      {/* The name screen readers hear starts with the visible label (WCAG 2.5.3) and adds which item it is for. */}
      <Button size={size} aria-label={`${label}, ${context}`} onClick={() => copy(text)}>
        {label}
      </Button>
      <CopyStatus state={state} />
    </span>
  );
}

/** How long the button shows "Copied" before it reads "Copy link" again. */
export const COPIED_FOR_MS = 3000;

/**
 * Copies the address of this view (the tab, filters and open finding are in it), for sharing.
 * Once copied, the button itself says so (an accent outline, a tick and "Copied") for a few
 * seconds, and a hidden status tells screen readers; only a failure is written out beside it.
 */
export function CopyLinkButton() {
  const [state, copy] = useCopy();
  const [shown, setShown] = useState(0);
  const copied = state === "copied" && shown > 0;
  useEffect(() => {
    if (shown === 0) return;
    const timer = window.setTimeout(() => setShown(0), COPIED_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <span className="copy">
      <Button
        className={copied ? "button-copied" : undefined}
        onClick={() => {
          copy(window.location.href);
          setShown((n) => n + 1);
        }}
      >
        {copied ? (
          <>
            <TickIcon />
            Copied
          </>
        ) : (
          "Copy link"
        )}
      </Button>
      <span role="status" className={state === "failed" ? "copy-status" : "visually-hidden"}>
        {state === "failed"
          ? "Couldn't copy: select the address bar and copy it by hand."
          : copied
            ? "Link copied."
            : ""}
      </span>
    </span>
  );
}

function TickIcon() {
  return (
    <svg className="copied-tick" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M5 12.5l4.5 4.5L19 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
