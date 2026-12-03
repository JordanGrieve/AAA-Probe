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

/** How long the button shows "Copied" before it reads its label again. */
export const COPIED_FOR_MS = 3000;

/**
 * Copies `text` and shows so on the button itself: an accent outline, a tick and "Copied" for a
 * few seconds, with a hidden status that says it to screen readers. Only a failure is written
 * out beside it.
 */
export function CopyInPlaceButton({
  text,
  label,
  context,
  said,
  failed,
  className,
}: {
  /** What to copy, read at the moment of the click. */
  text: () => string;
  label: string;
  /** Added to the name screen readers hear, after the visible words (WCAG 2.5.3). */
  context?: string;
  /** What the hidden status says once copied. */
  said: string;
  /** What is written beside the button if the copy fails. */
  failed: string;
  className?: string;
}) {
  const [state, copy] = useCopy();
  const [shown, setShown] = useState(0);
  const copied = state === "copied" && shown > 0;
  const words = copied ? "Copied" : label;
  useEffect(() => {
    if (shown === 0) return;
    const timer = window.setTimeout(() => setShown(0), COPIED_FOR_MS);
    return () => window.clearTimeout(timer);
  }, [shown]);
  return (
    <span className="copy">
      {/* The name follows the visible words, "Copied" included (WCAG 2.5.3, level A: a voice user
          says what they see). The status below says it too, because a name change on the focused
          button isn't announced by every screen reader; so some say it twice. That is the price
          of keeping "Copied" on the button (Jordan's choice, PR #70) without failing 2.5.3: the
          December 2026 audit's "said twice" fix kept the name "Copy …" and failed it. */}
      <Button
        className={[className, copied ? "button-copied" : undefined].filter(Boolean).join(" ") || undefined}
        aria-label={context === undefined ? undefined : `${words}, ${context}`}
        onClick={() => {
          copy(text());
          setShown((n) => n + 1);
        }}
      >
        {copied ? (
          <>
            <TickIcon />
            Copied
          </>
        ) : (
          label
        )}
      </Button>
      <span role="status" className={state === "failed" ? "copy-status" : "visually-hidden"}>
        {state === "failed" ? failed : copied ? said : ""}
      </span>
    </span>
  );
}

/** Copies the address of this view (the tab, filters and open finding are in it), for sharing. */
export function CopyLinkButton() {
  return (
    <CopyInPlaceButton
      text={() => window.location.href}
      label="Copy link"
      said="Link copied."
      failed="Couldn't copy: select the address bar and copy it by hand."
    />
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
