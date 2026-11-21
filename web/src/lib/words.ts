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

const NOT_TESTED_REASONS: Record<NotTested["reason"], string> = {
  hidden: "Hidden (display: none, visibility: hidden, or inside something that is), so there is nothing on screen to measure.",
  "zero-size": "It has no painted area, so there is nothing on screen to measure.",
  "visually-hidden": "Visually hidden: screen-reader text inside a clipping box of 1px or less, not shown on screen.",
  "loading-skeleton": "A loading placeholder, left out because it is replaced once the page has loaded.",
  "background-clipped-text": "The letters are painted with a background image or gradient, which Probe can't sample yet.",
  "unresolvable-colour": "Probe couldn't read the text colour.",
  transparent: "The text colour is fully transparent.",
  "obscured-or-offscreen": "It was never fully on screen and uncovered, even after scrolling to it.",
  "scan-limit-reached": "Probe's screenshot budget for this page ran out before it got here.",
  "no-ground-pixels": "The letters covered no whole pixel, so there was no background to sample.",
};

export function notTestedReason(reason: NotTested["reason"]): string {
  return NOT_TESTED_REASONS[reason];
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
