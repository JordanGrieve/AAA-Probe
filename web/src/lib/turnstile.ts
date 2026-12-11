// Cloudflare Turnstile, the bot check on the scan form (the API's side is
// service/src/main/java/dev/probe/api/BotCheck.java). Its widget runs in the visitor's browser
// and hands back a token; the scan request carries the token, and the API asks Cloudflare
// whether it is real. Most people see nothing ("interaction-only"); when Cloudflare is unsure it
// shows one checkbox.
//
// NEXT_PUBLIC_TURNSTILE_SITE_KEY is the widget's site key. It is public by design (it is in
// every page that shows the widget); the secret key is only ever on the API. Unset, there is no
// widget and no token is sent, which is right while the API's check is off too.
//
// NEXT_PUBLIC_TURNSTILE_SCRIPT replaces Cloudflare's script, for the tests only: the scan build
// (scripts/build-scan.mjs) points it at the mock API's stand-in, so tests never reach Cloudflare.
// Both are read at build time and written out in full so Next.js inlines them.

/** Cloudflare's script, loaded straight from Cloudflare (it must not be copied or proxied). */
const CLOUDFLARE_SCRIPT = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** The site key, or null when it isn't set. */
function turnstileSiteKey(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? "";
  return trimmed === "" ? null : trimmed;
}

export const TURNSTILE_SITE_KEY = turnstileSiteKey(process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY);
export const TURNSTILE_SCRIPT = process.env.NEXT_PUBLIC_TURNSTILE_SCRIPT?.trim() || CLOUDFLARE_SCRIPT;

/** The part of Turnstile's browser API Probe uses (developers.cloudflare.com/turnstile). */
export interface TurnstileOptions {
  sitekey: string;
  action: string;
  appearance: "always" | "execute" | "interaction-only";
  size: "normal" | "compact" | "flexible";
  "refresh-expired": "auto" | "manual" | "never";
  "response-field": boolean;
  callback: (token: string) => void;
  "before-interactive-callback": () => void;
  "after-interactive-callback": () => void;
  "expired-callback": () => void;
  "error-callback": () => void;
}

export interface Turnstile {
  render(container: HTMLElement, options: TurnstileOptions): string | undefined;
  reset(widgetId: string): void;
  remove(widgetId: string): void;
}

declare global {
  interface Window {
    turnstile?: Turnstile;
  }
}

let loading: Promise<Turnstile> | null = null;

/** Loads the script once per page, however many widgets ask for it. Rejects if it can't load. */
export function loadTurnstile(src: string = TURNSTILE_SCRIPT): Promise<Turnstile> {
  if (window.turnstile !== undefined) return Promise.resolve(window.turnstile);
  if (loading !== null) return loading;
  loading = new Promise<Turnstile>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.async = true;
    script.onload = () => {
      if (window.turnstile !== undefined) resolve(window.turnstile);
      else reject(new Error("The Turnstile script loaded but didn't start."));
    };
    script.onerror = () => {
      // A later widget may try again (the network may be back).
      loading = null;
      script.remove();
      reject(new Error("The Turnstile script didn't load."));
    };
    document.head.appendChild(script);
  });
  return loading;
}
