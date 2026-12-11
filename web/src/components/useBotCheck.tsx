"use client";

// The Turnstile widget (lib/turnstile.ts) behind a scan button: renders it into `slot` once the
// page is up, keeps the newest token, and hands it out for one scan. Each token works once, so
// after every answer from the API the widget is reset for a fresh one. With no site key there is
// no widget and every scan goes without a token.
import { useCallback, useEffect, useRef, useState } from "react";
import { tokenWaits } from "@/lib/token-wait";
import { TURNSTILE_SCRIPT, TURNSTILE_SITE_KEY, loadTurnstile } from "@/lib/turnstile";

/** How long a scan waits for a token before going without one (the API then says what failed). */
const TOKEN_WAIT_MS = 30_000;

export interface BotCheck {
  /** A token for one scan, or null with no widget, or when none came (blocked, failed, too slow). */
  token(): Promise<string | null>;
  /** Spends the current token: the widget fetches another. Call after every answer from the API. */
  reset(): void;
}

/** Where the widget goes, as a callback ref. Empty unless Cloudflare needs the person to tick a box. */
export type BotCheckSlot = (element: HTMLDivElement | null) => void;

/** `[slot, check, asks]`: put `slot` on the element the widget goes in; `asks` while its checkbox shows. */
export function useBotCheck(
  siteKey: string | null = TURNSTILE_SITE_KEY,
  src: string = TURNSTILE_SCRIPT,
): [BotCheckSlot, BotCheck, boolean] {
  const [container, slot] = useState<HTMLDivElement | null>(null);
  // Cloudflare is showing its checkbox.
  const [asks, setAsks] = useState(false);
  const widget = useRef<string | null>(null);
  const current = useRef<string | null>(null);
  // The scans waiting for a token: each timer is cleared when the token comes, and a scan that
  // gave up waiting is taken off the list (lib/token-wait.ts).
  const [waits] = useState(() => tokenWaits(TOKEN_WAIT_MS));
  // True once the script failed to load or the widget failed, until a token comes after all:
  // a scan then goes at once without one rather than waiting.
  const failed = useRef(false);

  const answer = useCallback((token: string | null) => waits.answer(token), [waits]);

  useEffect(() => {
    if (siteKey === null || container === null) return;
    let gone = false;
    loadTurnstile(src)
      .then((turnstile) => {
        if (gone) return;
        const id = turnstile.render(container, {
          sitekey: siteKey,
          action: "scan",
          appearance: "interaction-only",
          // The checkbox, when it shows, is 300px wide; a narrow window gets the compact one.
          size: window.innerWidth < 400 ? "compact" : "normal",
          "refresh-expired": "auto",
          // The form never posts itself, so no hidden field is needed.
          "response-field": false,
          callback: (token) => {
            failed.current = false;
            current.current = token;
            answer(token);
          },
          "before-interactive-callback": () => setAsks(true),
          "after-interactive-callback": () => setAsks(false),
          "expired-callback": () => {
            current.current = null;
          },
          "error-callback": () => {
            failed.current = true;
            current.current = null;
            answer(null);
          },
        });
        widget.current = id ?? null;
      })
      .catch(() => {
        failed.current = true;
        answer(null);
      });
    return () => {
      gone = true;
      if (widget.current !== null) window.turnstile?.remove(widget.current);
      widget.current = null;
      current.current = null;
    };
  }, [container, siteKey, src, answer]);

  const token = useCallback((): Promise<string | null> => {
    if (siteKey === null) return Promise.resolve(null);
    if (current.current !== null) return Promise.resolve(current.current);
    if (failed.current) return Promise.resolve(null);
    return waits.wait();
  }, [siteKey, waits]);

  const reset = useCallback(() => {
    current.current = null;
    if (widget.current !== null) window.turnstile?.reset(widget.current);
  }, []);

  return [slot, { token, reset }, asks];
}
