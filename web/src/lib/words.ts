// Formatting and plain-language wording, kept apart from the components so it can be tested.
// HANDOFF §10: no verdict words (tests/wording.ts lists them). tests/unit/wording.test.ts scans
// this folder for them.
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
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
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
 * A colour as Probe reports it, in words: "#9397ab", or "#000000 at opacity 0.20" for an
 * 8-digit hex, whose last two digits are the alpha.
 */
export function describeColour(hex: string): string {
  if (/^#[0-9a-f]{8}$/i.test(hex)) {
    const alpha = parseInt(hex.slice(7, 9), 16) / 255;
    return `${hex.slice(0, 7)} at opacity ${alpha.toFixed(2)}`;
  }
  return hex;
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
      "The letters are painted with a background image or gradient (background-clip: text). Probe can't sample those colours yet, so a person needs to check this text by eye.",
  },
  "unresolvable-colour": {
    title: "Colour couldn't be read",
    explanation: "Probe couldn't work out the text colour, so a person needs to check this text by eye.",
  },
  transparent: {
    title: "Transparent text",
    explanation:
      "The text colour is fully transparent, so the text isn't drawn. If something else draws it (an image or a shadow), a person needs to check it by eye.",
  },
  "obscured-or-offscreen": {
    title: "Covered or off screen",
    explanation:
      "It was never fully on screen and uncovered, even after Probe scrolled to it (for example under a sticky header or outside the window). A person needs to check it where it is shown.",
  },
  "scan-limit-reached": {
    title: "Scan limit reached",
    explanation: "Probe's screenshot budget for this page ran out before it got here. Scanning the page again in parts would reach it.",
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

export function probeLabel(probe: "contrast" | "axe"): string {
  return probe === "contrast" ? "Probe's contrast check" : "axe-core";
}

/** Why a contrast finding has no fix at a level. */
export function unavailableFixReason(reason: ContrastFinding["unavailableFixes"][number]["reason"]): string {
  switch (reason) {
    case "unreachable-by-colour":
      return "No text colour reaches this level on this background at this opacity. The background or the opacity has to change.";
    case "failed-verification":
      return "A colour was computed, but it didn't reach the level when Probe measured it again in the page, so it isn't shown.";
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
      return "A shared colour was computed, but it didn't reach the level on every item when Probe measured it again in the page, so it isn't shown. Each item's own fix is listed under Findings.";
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
export const SCAN_FAILURES: Record<"blocked-address" | "load-failed" | "timeout" | "internal", string> = {
  "blocked-address":
    "Probe didn't scan this page, because its address leads to a private network or to the scanner's own computer, which the scanner never visits.",
  "load-failed": "The page couldn't be loaded. Check that the address is right and the site is up, then scan again.",
  timeout:
    "The page took more than two minutes to load and measure, so the scan was stopped. Very long or slow pages can do this.",
  internal: "Something went wrong inside the scanner, not on your page. Try again in a few minutes.",
};

/** The scan box's answer to a 429, from its Retry-After. */
export function rateLimitedText(seconds: number | null): string {
  let wait = "in a few minutes";
  if (seconds !== null) {
    wait = seconds <= 90 ? `in ${plural(Math.max(1, seconds), "second", "seconds")}` : `in ${plural(Math.ceil(seconds / 60), "minute", "minutes")}`;
  }
  return `Too many scans have been started from your address. Try again ${wait}.`;
}

/** The scan box's answer to a 400 that came without a message of its own. */
export function refusedText(code: "invalid-url" | "blocked-address"): string {
  return code === "blocked-address"
    ? "That address leads to a private network or to the scanner's own computer, which the scanner never visits."
    : "That isn't an address Probe can scan. Enter the address of a web page, starting with https://.";
}

export const SCAN_UNREACHABLE = "Probe's scanner can't be reached right now.";
