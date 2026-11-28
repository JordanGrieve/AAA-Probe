// Formatting and plain-language wording, kept apart from the components so it can be tested.
// HANDOFF §10: no verdict words (tests/wording.ts lists them). tests/unit/wording.test.ts scans
// this folder for them.
import type { FailureCode, RateLimit } from "./scan-api";
import type { ContrastFinding, HumanReview, NotTested } from "./report";

/**
 * A contrast ratio for display, as "6.10:1". Rounded down, never up (the schema's rule), so a
 * ratio of 6.999 never shows as 7.00. toPrecision first removes binary noise such as
 * 4.35 * 100 = 434.99999999999994.
 */
export function formatRatio(ratio: number): string {
  const hundredths = Math.floor(Number((ratio * 100).toPrecision(12)));
  return `${(hundredths / 100).toFixed(2)}:1`;
}

/** A required ratio, as "7:1" or "4.5:1". These are exact values from WCAG, not measurements. */
export function formatRequired(required: number): string {
  return `${required}:1`;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * An ISO time as "21 November 2026, 21:35 UTC". Built by hand rather than with Intl so the
 * page rendered at build time and in the browser always agree.
 */
export function formatScanDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  const hh = String(date.getUTCHours()).padStart(2, "0");
  const mm = String(date.getUTCMinutes()).padStart(2, "0");
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}, ${hh}:${mm} UTC`;
}

/**
 * A colour as Probe reports it, written for developers: "#9397ab", or "#000000 at opacity 0.20"
 * for an 8-digit hex, whose last two digits are the alpha. Used in code-like places (Markdown,
 * headlines next to the CSS); for people, use colourWords.
 */
export function colourCode(hex: string): string {
  const colour = parseHexColour(hex);
  if (colour === null || colour.alpha >= OPAQUE) {
    return colour === null ? hex : colour.hex;
  }
  return `${colour.hex} at opacity ${colour.alpha.toFixed(2)}`;
}

/** An alpha this close to 1 is drawn as solid. */
const OPAQUE = 0.995;

export interface HexColour {
  /** The colour without its alpha, as "#rrggbb", lower case. */
  hex: string;
  r: number;
  g: number;
  b: number;
  /** 0 to 1. */
  alpha: number;
}

/** "#rgb", "#rgba", "#rrggbb" or "#rrggbbaa", or null for anything else. */
export function parseHexColour(text: string): HexColour | null {
  const match = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(text.trim());
  if (match === null) return null;
  let digits = (match[1] ?? "").toLowerCase();
  if (digits.length <= 4) {
    digits = [...digits].map((d) => d + d).join("");
  }
  const byte = (i: number) => parseInt(digits.slice(i, i + 2), 16);
  return {
    hex: `#${digits.slice(0, 6)}`,
    r: byte(0),
    g: byte(2),
    b: byte(4),
    alpha: digits.length === 8 ? byte(6) / 255 : 1,
  };
}

/** Hue, saturation and lightness (HSL, each 0 to 1 except hue in degrees): enough to name a colour. */
function hsl({ r, g, b }: HexColour): { h: number; s: number; l: number } {
  const [rr, gg, bb] = [r / 255, g / 255, b / 255];
  const max = Math.max(rr, gg, bb);
  const min = Math.min(rr, gg, bb);
  const l = (max + min) / 2;
  const d = max - min;
  if (d === 0) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h: number;
  if (max === rr) h = ((gg - bb) / d + 6) % 6;
  else if (max === gg) h = (bb - rr) / d + 2;
  else h = (rr - gg) / d + 4;
  return { h: h * 60, s, l };
}

const HUES: [upTo: number, name: string][] = [
  [15, "red"],
  [45, "orange"],
  [70, "yellow"],
  [165, "green"],
  [195, "teal"],
  [240, "blue"],
  [275, "violet"],
  [300, "purple"],
  [340, "pink"],
  [360, "red"],
];

/**
 * A rough everyday name for a colour, from its hue, saturation and lightness: "blue-grey",
 * "very dark blue-grey", "white". `short` leaves out how light or dark it is ("blue-grey").
 * Alpha is ignored here; colourWords says it. Null when the text isn't a hex colour.
 */
export function colourName(hex: string, short = false): string | null {
  const colour = parseHexColour(hex);
  if (colour === null) return null;
  const { h, s, l } = hsl(colour);
  if (l <= 0.06) return "black";
  if (l >= 0.97) return "white";
  if (s < 0.1) {
    if (short) return "grey";
    if (l < 0.2) return "very dark grey";
    if (l < 0.38) return "dark grey";
    if (l < 0.68) return "grey";
    if (l < 0.85) return "light grey";
    return "very light grey";
  }
  let hue = HUES.find(([upTo]) => h < upTo)?.[1] ?? "red";
  if (hue === "orange" && l < 0.4) hue = "brown";
  const base = s < 0.3 ? `${hue}-grey` : hue;
  if (short) return base;
  if (l < 0.2) return `very dark ${base}`;
  if (l < 0.38) return `dark ${base}`;
  if (l >= 0.85) return `very light ${base}`;
  if (l >= 0.68) return `light ${base}`;
  return base;
}

/** How see-through a colour with this alpha is, in words. */
function opacityWords(alpha: number): string {
  if (alpha < 0.15) return "almost invisible";
  if (alpha < 0.4) return "mostly see-through";
  if (alpha < 0.65) return "about half see-through";
  return "slightly see-through";
}

/**
 * A colour for people: its name, with the exact value kept for developers. The one way the
 * viewer writes a colour in sentences, so a panel never mixes "#ffffff7e" with "#ffffff at
 * opacity 0.49":
 *   "#9397ab"   -> "blue-grey (#9397ab)"
 *   "#ffffff7e" -> "white (#ffffff) at opacity 0.49, about half see-through"
 * Opacity is written as a number from 0 to 1, as in CSS, never as a percentage (HANDOFF §10).
 * Text that isn't a hex colour comes back as it is.
 */
export function colourWords(hex: string): string {
  const colour = parseHexColour(hex);
  const name = colourName(hex);
  if (colour === null || name === null) return hex;
  const solid = `${name} (${colour.hex})`;
  if (colour.alpha >= OPAQUE) return solid;
  return `${solid} at opacity ${colour.alpha.toFixed(2)}, ${opacityWords(colour.alpha)}`;
}

/** Whether `to` is lighter than `from` (HSL lightness), for "Lighten" or "Darken"; null if either isn't a colour or they are as light. */
export function lighter(from: string, to: string): boolean | null {
  const a = parseHexColour(from);
  const b = parseHexColour(to);
  if (a === null || b === null) return null;
  const la = hsl(a).l;
  const lb = hsl(b).l;
  return la === lb ? null : lb > la;
}

/** Text cut to about `max` characters at a word boundary, with an ellipsis when cut. */
export function truncate(text: string, max: number): string {
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  const space = cut.lastIndexOf(" ");
  return `${(space > max / 2 ? cut.slice(0, space) : cut).trimEnd()}…`;
}

/** "1.4.6 (AAA)" for the two contrast criteria; other criteria as given. */
export function criterionLabel(criterion: string): string {
  if (criterion === "1.4.3") return "1.4.3 (AA)";
  if (criterion === "1.4.6") return "1.4.6 (AAA)";
  return criterion;
}

export function plural(count: number, one: string, many: string): string {
  return `${count} ${count === 1 ? one : many}`;
}

/** What a contrast failure means, in one sentence with its numbers. */
export function contrastProblem(finding: ContrastFinding): string {
  const ratio = formatRatio(finding.ratio);
  const size = finding.largeText ? "large text" : "text of this size";
  if (finding.criteria.includes("1.4.3")) {
    return (
      `The contrast is ${ratio}. For ${size}, WCAG asks for at least ${formatRequired(finding.requiredAa)} ` +
      `at AA (1.4.3) and ${formatRequired(finding.requiredAaa)} at AAA (1.4.6).`
    );
  }
  return `The contrast is ${ratio}. For ${size}, WCAG asks for at least ${formatRequired(finding.requiredAaa)} at AAA (1.4.6).`;
}

export function humanReviewReason(item: HumanReview): string {
  const worst = formatRatio(item.worstRatio);
  const best = formatRatio(item.bestRatio);
  switch (item.reason) {
    case "non-uniform-ground":
      return (
        `The background changes behind this text (a gradient, an image or something overlapping). ` +
        `Against the worst pixel the contrast is ${worst}; against the best, ${best}. ` +
        `A person needs to judge whether the text can be read where it matters.`
      );
    case "opacity-group-ground":
      return (
        `A see-through parent element also paints a background behind this text, so the measured ` +
        `${worst} is an approximation. A person needs to check it by eye or with a colour picker.`
      );
  }
}

/** Each reason a piece of text wasn't measured: a short name, and what it means in plain words. */
export const NOT_TESTED_REASONS: Record<NotTested["reason"], { title: string; explanation: string }> = {
  hidden: {
    title: "Hidden",
    explanation:
      "Hidden with display: none or visibility: hidden, or inside something that is. Nothing is drawn on screen, so there is no contrast to measure. If it appears later (a menu or a dialog), a person should check it when it is open.",
  },
  "zero-size": {
    title: "No size",
    explanation: "It has no painted area, so nothing is drawn on screen and there is no contrast to measure.",
  },
  "visually-hidden": {
    title: "Visually hidden",
    explanation:
      "Screen-reader text: it sits inside a clipping box of 1px or less, so it is read aloud but not drawn on screen, and it has no contrast to measure.",
  },
  "loading-skeleton": {
    title: "Loading placeholder",
    explanation: "A placeholder shown while the page loads. It is replaced once loading finishes, so it was left out.",
  },
  "background-clipped-text": {
    title: "Letters painted with an image or gradient",
    explanation:
      "The letters are painted with a background image or gradient (background-clip: text). WCAG Checker can't sample those colours yet, so a person needs to check this text by eye.",
  },
  "unresolvable-colour": {
    title: "Colour couldn't be read",
    explanation: "WCAG Checker couldn't work out the text colour, so a person needs to check this text by eye.",
  },
  transparent: {
    title: "Transparent text",
    explanation:
      "The text colour is fully transparent, so the text isn't drawn. If something else draws it (an image or a shadow), a person needs to check it by eye.",
  },
  "obscured-or-offscreen": {
    title: "Covered or off screen",
    explanation:
      "It was never fully on screen and uncovered, even after WCAG Checker scrolled to it (for example under a sticky header or outside the window). A person needs to check it where it is shown.",
  },
  "scan-limit-reached": {
    title: "Scan limit reached",
    explanation:
      "WCAG Checker's screenshot budget for this page ran out before it got here. Scanning the page again in parts would reach it.",
  },
  "no-ground-pixels": {
    title: "Too small to sample",
    explanation:
      "The letters covered no whole pixel, so there was no background behind them to sample. A person needs to check this text by eye.",
  },
};

export function notTestedReason(reason: NotTested["reason"]): string {
  return NOT_TESTED_REASONS[reason].explanation;
}

export function notTestedTitle(reason: NotTested["reason"]): string {
  return NOT_TESTED_REASONS[reason].title;
}

/** What a person should look at for a contrast item automation couldn't decide. */
export function humanLookAt(item: HumanReview): string {
  switch (item.reason) {
    case "non-uniform-ground":
      return (
        "Look at the text where the background is lightest and darkest (shown outlined on the screenshot). " +
        "Decide whether every word can still be read there, at the size it is shown. If part of it can't, " +
        "give the text a solid or shaded background, or move it."
      );
    case "opacity-group-ground":
      return (
        "Look at the text as it is shown, and measure the colours with a colour picker: the text colour and " +
        "the background right behind the letters, both as drawn on screen. Compare the ratio with the one required."
      );
  }
}

const OWNER_WORDS: Record<"design" | "development" | "content", string> = {
  design: "Design",
  development: "Development",
  content: "Content",
};

/** "Design", "Development and content", "Design, development and content". */
export function ownersWords(owners: readonly ("design" | "development" | "content")[]): string {
  const last = owners[owners.length - 1];
  if (last === undefined) return "";
  const text = owners.length === 1 ? last : `${owners.slice(0, -1).join(", ")} and ${last}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function ownerLabel(owner: "design" | "development" | "content"): string {
  return OWNER_WORDS[owner];
}

/** The level filter's choices. "Up to" because WCAG's levels build on each other. */
export function levelLimitLabel(limit: "A" | "AA" | null): string {
  switch (limit) {
    case null:
      return "All levels (A, AA and AAA)";
    case "AA":
      return "A and AA";
    case "A":
      return "A only";
  }
}

/** The checks behind a rule finding: axe-core, or WCAG Checker's own keyboard, voice control and reflow checks. */
export type RuleProbe = "axe" | "keyboard" | "voice" | "reflow" | "structure" | "alt";

export function probeLabel(probe: "contrast" | RuleProbe): string {
  switch (probe) {
    case "contrast":
      return "WCAG Checker's contrast check";
    case "axe":
      return "axe-core";
    case "keyboard":
      return "WCAG Checker's keyboard check";
    case "voice":
      return "WCAG Checker's voice control check";
    case "reflow":
      return "WCAG Checker's reflow check";
    case "structure":
      return "WCAG Checker's page structure check";
    case "alt":
      return "WCAG Checker's alt text check";
  }
}

/** The link to a rule's page: axe-core's own, or W3C's explanation of the criterion for Probe's rules. */
export function ruleHelpLinkText(probe: RuleProbe, rule: string): string {
  return probe === "axe"
    ? `axe-core’s page about ${rule} (on Deque’s site)`
    : "W3C’s explanation of the criterion (Understanding WCAG 2.2)";
}

/** Why a rule finding needs a person, in a sentence. */
export function ruleUndecided(probe: RuleProbe): string {
  return probe === "axe"
    ? "axe-core couldn’t decide this one, so a person needs to check it."
    : "WCAG Checker measured this, but whether it is a problem depends on what the page means, so a person needs to check it.";
}

/** The heading over what a rule finding found: axe-core's words, or what Probe measured. */
export function ruleFoundHeading(probe: RuleProbe): string {
  return probe === "axe" ? "What axe-core found" : "What WCAG Checker measured";
}

/** Where the element's HTML in a rule finding came from. */
export function ruleHtmlSource(probe: RuleProbe): string {
  return probe === "axe" ? "as axe-core gave it" : "as WCAG Checker read it from the page";
}

/** Why a contrast finding has no fix at a level. */
export function unavailableFixReason(reason: ContrastFinding["unavailableFixes"][number]["reason"]): string {
  switch (reason) {
    case "unreachable-by-colour":
      return "No text colour reaches this level on this background at this opacity. The background or the opacity has to change.";
    case "failed-verification":
      return "A colour was computed, but it didn't reach the level when WCAG Checker measured it again in the page, so it isn't shown.";
  }
}

/** Why a fix group has no shared colour at a level. */
export function unavailableGroupFixReason(
  reason: "unreachable-by-colour" | "no-single-colour" | "failed-verification",
): string {
  switch (reason) {
    case "unreachable-by-colour":
      return "At least one of these can't reach this level with any text colour at its opacity: its background or opacity has to change.";
    case "no-single-colour":
      return "No one colour works on every background here: some backgrounds are lighter than the text and some darker. Each item's own fix is listed under Findings.";
    case "failed-verification":
      return "A shared colour was computed, but it didn't reach the level on every item when WCAG Checker measured it again in the page, so it isn't shown. Each item's own fix is listed under Findings.";
  }
}

export function limitationText(kind: "shadow-root" | "frame", count: number): string {
  return kind === "frame"
    ? `${plural(count, "frame", "frames")} (iframe or frame): the text inside wasn't measured.`
    : `${plural(count, "element", "elements")} with a shadow root: the text inside wasn't measured.`;
}

/** "level AA", or "levels A, AA and AAA". */
export function levelsWords(levels: readonly string[]): string {
  const last = levels[levels.length - 1];
  if (last === undefined) return "no level";
  if (levels.length === 1) return `level ${last}`;
  return `levels ${levels.slice(0, -1).join(", ")} and ${last}`;
}

/** WCAG's four principles, by the first digit of a criterion's number. */
export const PRINCIPLE_NAMES: Record<"1" | "2" | "3" | "4", string> = {
  "1": "Perceivable",
  "2": "Operable",
  "3": "Understandable",
  "4": "Robust",
};

// --- The hosted scan (components/ScanBox.tsx, components/ScanPage.tsx) ---

/** The progress list's steps, in order (lib/scan-api.ts progressStep gives the current one). */
export const SCAN_STEPS = ["Queued", "Starting browser", "Loading page", "Measuring"] as const;

/** What each failure code means, in one plain sentence (FRONTEND-PLAN §5, "Errors"). */
export const SCAN_FAILURES: Record<FailureCode, string> = {
  "blocked-address":
    "WCAG Checker didn't scan this page, because its address leads to a private network or to the scanner's own computer, which the scanner never visits.",
  "load-failed": "The page couldn't be loaded. Check that the address is right and the site is up, then scan again.",
  "site-blocked":
    "The site showed a bot check instead of its page, so there was nothing to scan. Its security service turns away automated visitors such as WCAG Checker. The site's owner can let the scanner through, or you can run WCAG Checker on your own computer, where the check may let you in.",
  timeout:
    "The page took more than two minutes to load and measure, so the scan was stopped. Very long or slow pages can do this.",
  internal: "Something went wrong inside the scanner, not on your page. Try again in a few minutes.",
};

/** Why a 429 refused a scan, one sentence per limit (lib/scan-api.ts RATE_LIMITS). */
const RATE_LIMITED: Record<RateLimit, string> = {
  address: "Too many scans have been started from your address.",
  site: "This site has been scanned as many times as WCAG Checker allows in a day.",
  daily: "WCAG Checker has run as many scans as it can today.",
  busy: "WCAG Checker is busy with other scans.",
};

/** The scan box's answer to a 429: which limit, and how long to wait from its Retry-After. */
export function rateLimitedText(seconds: number | null, limit: RateLimit = "address"): string {
  // With no Retry-After, a daily limit lasts until tomorrow; the others a few minutes.
  let wait = limit === "site" || limit === "daily" ? "tomorrow" : "in a few minutes";
  if (seconds !== null) {
    if (seconds <= 90) wait = `in ${plural(Math.max(1, seconds), "second", "seconds")}`;
    else if (seconds <= 90 * 60) wait = `in ${plural(Math.ceil(seconds / 60), "minute", "minutes")}`;
    else wait = `in ${plural(Math.ceil(seconds / 3600), "hour", "hours")}`;
  }
  return `${RATE_LIMITED[limit]} Try again ${wait}.`;
}

/** The scan box's answer when the bot check (lib/turnstile.ts) refused a scan with no message. */
export const BOT_CHECK_FAILED =
  "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.";

/** The scan box's answer to a 400 that came without a message of its own. */
export function refusedText(code: "invalid-url" | "blocked-address"): string {
  return code === "blocked-address"
    ? "That address leads to a private network or to the scanner's own computer, which the scanner never visits."
    : "That isn't an address WCAG Checker can scan. Enter the address of a web page, starting with https://.";
}

/**
 * The footer's privacy line (components/SiteFooter.tsx): what the site sends where. With the bot
 * check on (lib/turnstile.ts), the scan buttons load Cloudflare's script, so "no third-party
 * requests" would no longer be true there.
 */
export function privacyText(scanOn: boolean, botCheckOn: boolean): string {
  const stays = "nothing you open is uploaded: reports stay in your browser.";
  if (!scanOn) return `No analytics or third-party requests, and ${stays}`;
  const scan = "A hosted scan sends WCAG Checker's scanner only the address you type.";
  if (!botCheckOn) return `No analytics or third-party requests, and ${stays} ${scan}`;
  return `No analytics, and ${stays} ${scan} Where you can start a scan, Cloudflare Turnstile checks that a person is scanning.`;
}

export const SCAN_UNREACHABLE = "WCAG Checker's scanner can't be reached right now.";
