"use client";

import { useState } from "react";

type CopyState = "idle" | "copied" | "failed";

function useCopy(): [CopyState, (text: string) => void] {
  const [state, setState] = useState<CopyState>("idle");
  function copy(text: string) {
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
export function CopyButton({ text, label, context }: { text: string; label: string; context: string }) {
  const [state, copy] = useCopy();
  return (
    <span className="copy">
      {/* The name screen readers hear starts with the visible label (WCAG 2.5.3) and adds which item it is for. */}
      <button type="button" className="button button-small" aria-label={`${label}, ${context}`} onClick={() => copy(text)}>
        {label}
      </button>
      <CopyStatus state={state} />
    </span>
  );
}

/** Copies the address of this view (the tab, filters and open finding are in it), for sharing. */
export function CopyLinkButton() {
  const [state, copy] = useCopy();
  return (
    <span className="copy">
      <button type="button" className="button" onClick={() => copy(window.location.href)}>
        Copy link
      </button>
      <CopyStatus state={state} />
    </span>
  );
}
