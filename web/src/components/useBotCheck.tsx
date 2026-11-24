"use client";

// The Turnstile widget (lib/turnstile.ts) behind a scan button: renders it into `slot` once the
// page is up, keeps the newest token, and hands it out for one scan. Each token works once, so
// after every answer from the API the widget is reset for a fresh one. With no site key there is
// no widget and every scan goes without a token.
import { useCallback, useEffect, useRef, useState } from "react";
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

/** `[slot, check]`, like useState: put `slot` on the element the widget goes in. */
export function useBotCheck(
  siteKey: string | null = TURNSTILE_SITE_KEY,
  src: string = TURNSTILE_SCRIPT,
): [BotCheckSlot, BotCheck] {
  const [container, slot] = useState<HTMLDivElement | null>(null);
  const widget = useRef<string | null>(null);
  const current = useRef<string | null>(null);
  const waiting = useRef<((token: string | null) => void)[]>([]);
  // True once the script failed to load or the widget failed, until a token comes after all:
  // a scan then goes at once without one rather than waiting.
  const failed = useRef(false);

  const answer = useCallback((token: string | null) => {
    const resolvers = waiting.current;
    waiting.current = [];
    for (const resolve of resolvers) resolve(token);
  }, []);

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
    return new Promise((resolve) => {
      waiting.current.push(resolve);
      setTimeout(() => resolve(null), TOKEN_WAIT_MS);
    });
  }, [siteKey]);

  const reset = useCallback(() => {
    current.current = null;
    if (widget.current !== null) window.turnstile?.reset(widget.current);
  }, []);

  return [slot, { token, reset }];
}
