"use client";

import { useState } from "react";

/** Copies `text` to the clipboard and says whether it worked. */
export function CopyButton({ text, label, context }: { text: string; label: string; context: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  function copy() {
    if (navigator.clipboard === undefined) {
      setState("failed");
      return;
    }
    navigator.clipboard.writeText(text).then(
      () => setState("copied"),
      () => setState("failed"),
    );
  }

  return (
    <span className="copy">
      {/* The name screen readers hear starts with the visible label (WCAG 2.5.3) and adds which item it is for. */}
      <button type="button" className="button button-small" aria-label={`${label}, ${context}`} onClick={copy}>
        {label}
      </button>
      <span role="status" className="copy-status">
        {state === "copied" ? "Copied." : state === "failed" ? "Couldn't copy: select the text and copy it by hand." : ""}
      </span>
    </span>
  );
}
