// Formatting and plain-language wording, kept apart from the components so it can be tested.
// HANDOFF §10: no verdict words (tests/wording.ts lists them). tests/unit/wording.test.ts scans
// this folder for them.
import { OPAQUE, colourName, parseHexColour } from "./colour";
import type { Check, CheckAudit, FailureCode, RateLimit } from "./scan-api";
import type { ReportTab } from "./url-state";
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

/** "1 failure", "2 failures": the count and the word that goes with it. */
export function plural(count: number, one: string, many: string): string {
  return `${count} ${pluralWord(count, one, many)}`;
}

/**
 * The word alone that goes with a count, for a number drawn apart from its word ("12" big, then
 * "findings") or a verb or pronoun that agrees with it ("is"/"are", "it"/"them").
 */
export function pluralWord(count: number, one: string, many: string): string {
  return count === 1 ? one : many;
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
      return "All levels";
    case "AA":
      return "A and AA";
    case "A":
      return "A only";
  }
}

/** The checks behind a rule finding: axe-core, or WCAG Checker's own keyboard, voice control and reflow checks. */
export type RuleProbe = "axe" | "keyboard" | "voice" | "reflow" | "structure" | "alt";

/** A check's name in a word or two, where a finding has no ratio to lead with. */
export function probeName(probe: RuleProbe): string {
  switch (probe) {
    case "axe":
      return "axe-core";
    case "keyboard":
      return "Keyboard";
    case "voice":
      return "Voice control";
    case "reflow":
      return "Narrow screen";
    case "structure":
      return "Page structure";
    case "alt":
      return "Alt text";
  }
}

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
export function ruleHelpLinkText(probe: RuleProbe, rule: string, helpUrl: string): string {
  return probe === "axe"
    ? `axe-core’s page about ${rule} (on Deque’s site)`
    : `W3C’s explanation of ${criterionFromUrl(helpUrl)} (Understanding WCAG 2.2)`;
}

/** The criterion a page of Understanding WCAG 2.2 is about, from its address: ".../focus-visible.html". */
function criterionFromUrl(url: string): string {
  const name = /\/([a-z0-9-]+)\.html/.exec(url)?.[1];
  return name === undefined ? "the criterion" : `“${name.replaceAll("-", " ")}”`;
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
/** The report's tabs (components/ReportTabs.tsx), and each findings list's heading. */
export const TAB_LABELS: Record<ReportTab, string> = {
  overview: "Overview",
  "fix-first": "What to fix first",
  failed: "Failed",
  "needs-human": "Needs a human",
  "not-tested": "Not tested",
  structure: "Page structure",
  keyboard: "Keyboard",
  reflow: "Narrow screen",
  coverage: "Coverage",
};

/**
 * Where the problems are, when a scan failed nothing and left nothing to a person. "Found" and
 * "measured" are the point: a scan can't show there are none (HANDOFF §10).
 */
export const NO_PROBLEMS = "No problems found in what was measured.";

/** The tab bar's buttons (components/ReportTabs.tsx): a phone's, which says Close once open, and a tablet's. */
export const SECTIONS_NAV = {
  sections: "Sections",
  close: "Close",
  more: "More",
  /** For screen readers, before the name of the section showing. */
  showing: "Showing",
} as const;

/** Which list a finding is in, as its tag says it (components/ui/Tag.tsx, StateTag). */
export const STATE_LABELS: Record<"failed" | "needs-human" | "exempt", string> = {
  failed: "Failed",
  "needs-human": "Needs a human",
  exempt: "Measured, but not required",
};

export const SCAN_STEPS = ["Queued", "Starting browser", "Loading page", "Measuring"] as const;

/** What the scanner is doing in each of them, under its name. */
export const SCAN_STEP_NOTES: Record<(typeof SCAN_STEPS)[number], string> = {
  Queued: "Waiting for a free scanner.",
  "Starting browser": "A real Chromium browser, just for your page.",
  "Loading page": "Letting it settle, then scrolling to the bottom and back.",
  Measuring: "Reading colours, pressing Tab, trying a narrow screen.",
};

/** What each failure code means, in one plain sentence (FRONTEND-PLAN §5, "Errors"). */
export const SCAN_FAILURES: Record<FailureCode, string> = {
  "blocked-address":
    "WCAG Checker didn't scan this page, because its address leads to a private network or to the scanner's own computer, which the scanner never visits.",
  "load-failed": "The page couldn't be loaded.",
  "site-blocked": "The site showed a bot check instead of its page, so there was nothing to scan.",
  timeout: "The page took more than two minutes to load and measure, so the scan was stopped.",
  internal: "Something went wrong inside the scanner, not on your page.",
};

/**
 * How far a scan that failed got, as the progress list shows it: the steps it had done, the one it
 * stopped at, and those it didn't do. The service keeps the reason, not the step, so each says
 * only what its reason makes certain, the same on every visit. Only a bot check is sure to have
 * been seen in a browser: an address is checked again before the browser starts, and the two
 * minutes can run out while it does. A time-out may have come while loading or measuring, and a
 * fault in the scanner at any point after the queue.
 */
export const SCAN_STOPS: Record<FailureCode, { done: readonly string[]; stopped: string; notDone: readonly string[] }> =
  {
    "blocked-address": { done: ["Queued"], stopped: "Loading page", notDone: ["Measuring"] },
    "load-failed": { done: ["Queued"], stopped: "Loading page", notDone: ["Measuring"] },
    // The scanner's stage is already "measuring" as it looks for a bot check, but it measures nothing.
    "site-blocked": { done: ["Queued", "Starting browser"], stopped: "Loading page", notDone: ["Measuring"] },
    timeout: { done: ["Queued"], stopped: "Loading and measuring page", notDone: [] },
    internal: { done: ["Queued"], stopped: "Scanning page", notDone: [] },
  };

/**
 * What the person can do about each failure, under the sentence above: each a few words to act
 * on and one sentence saying why. Ways on, the likeliest first; the page numbers them.
 */
export const SCAN_FAILURE_OPTIONS: Record<FailureCode, readonly { title: string; detail: string }[]> = {
  "blocked-address": [
    {
      title: "Scan a page on the public web",
      detail: "The hosted scanner only visits addresses that anyone on the internet can reach.",
    },
  ],
  "load-failed": [
    { title: "Check the address", detail: "A mistyped address, or a page that has moved, can't be loaded." },
    { title: "Check that the site is up", detail: "Open the page in your own browser. If it loads there, scan again." },
  ],
  "site-blocked": [
    { title: "Run WCAG Checker on your own computer", detail: "From there the bot check may let you in." },
    {
      title: "Ask the site's owner to let the scanner through",
      detail: "The site's security service turns away automated visitors such as WCAG Checker.",
    },
  ],
  timeout: [
    { title: "Scan again", detail: "A site that was slow for a moment may load in time on a second try." },
    { title: "Scan a shorter page", detail: "Very long or slow pages can take more than two minutes to measure." },
  ],
  internal: [
    {
      title: "Scan again in a few minutes",
      detail: "The fault is the scanner's, so there is nothing to change on your page.",
    },
  ],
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

/** The scan box's answer to a 400 invalid-pages without a message: the box asked for more pages than the scanner allows. */
export const INVALID_PAGES =
  "The scanner didn't accept the number of pages to check. Untick “Also check up to 4 more pages” to scan this page alone.";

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
  const stays = "the prompt for your agent is made here in your browser.";
  if (!scanOn) return `No analytics or third-party requests, and ${stays}`;
  const scan = "A hosted scan sends WCAG Checker's scanner only the address you type.";
  if (!botCheckOn) return `No analytics or third-party requests, and ${stays} ${scan}`;
  return `No analytics, and ${stays} ${scan} Where you can start a scan, Cloudflare Turnstile checks that a person is scanning.`;
}

export const SCAN_UNREACHABLE = "WCAG Checker's scanner can't be reached right now.";

// --- A check of several pages (components/ScanBox.tsx, components/CheckPage.tsx) ---

/** The scan box's opt-in, unticked at first: the address given and up to four more. */
export const CHECK_PAGES_LABEL = "Also check up to 4 more pages from this site";

/** The scan box's hint under the address: how long it takes, and what is sent. */
export function scanHintText(severalPages: boolean): string {
  return severalPages
    ? "Free. No sign-up. Several pages take a few minutes. Only the address you type is sent: WCAG Checker finds the other pages on the site itself. The pages must be public, and the results open here when they’re done."
    : "Free. No sign-up. About 30 seconds. Only the address you type is sent. The page must be public, and the report opens here when it’s done.";
}

/** A page of a check, in a word or two: where its scan has got to. */
export function checkPageState(page: CheckAudit): string {
  switch (page.status) {
    case "queued":
      return "Queued";
    case "running":
      return page.stage === "measuring" ? "Measuring" : "Loading";
    case "done":
      return "Done";
    case "failed":
      return "Couldn’t be scanned";
  }
}

/** The check's progress, for its live region: said when a page moves on, is added or finishes. */
export function checkProgressText(check: Check): string {
  const [first] = check.audits;
  if (first === undefined) return "Asking the scanner how the check is going.";
  if (check.audits.length === 1 && check.status !== "done") return `The first page: ${checkPageState(first)}.`;
  const finished = check.audits.filter((page) => page.status === "done" || page.status === "failed").length;
  return `${finished} of ${plural(check.audits.length, "page", "pages")} finished.`;
}

/** Where a finished check's other pages came from, or why there were none. */
export function foundInText(foundIn: Check["foundIn"], firstPageScanned = false): string {
  switch (foundIn) {
    case "other":
      return "The other pages were found on the site itself.";
    case "sitemap":
      return "The other pages came from the site’s sitemap, picked from across the site.";
    case "menu":
      return "WCAG Checker found no other pages in a sitemap, so these came from the links in the site’s menu.";
    case "none":
      return "WCAG Checker found no other pages it could check on this site, so only this page was checked.";
    case "unread":
      return "WCAG Checker couldn’t look for more pages on this site this time, so only this page was checked.";
    case null:
      // No source is said either way: the first page failed, so nothing looked, or (while a
      // release is going out) an older worker scanned it without looking for more pages.
      return firstPageScanned
        ? "WCAG Checker didn’t look for more pages on this site this time, so only this page was checked."
        : "The first page couldn’t be scanned, so WCAG Checker didn’t look for more pages.";
  }
}

/** foundInText for a finished check, or null when pages were found but a limit kept them all out (stoppedByText says so). */
export function pagesSourceText(check: Check): string | null {
  const found = check.foundIn === "sitemap" || check.foundIn === "menu" || check.foundIn === "other";
  if (found && check.audits.length === 1) return null;
  return foundInText(check.foundIn, check.audits[0]?.status === "done");
}

/** Why fewer pages were checked than asked for, when a limit kept some out. */
export function stoppedByText(stoppedBy: Check["stoppedBy"]): string | null {
  switch (stoppedBy) {
    case null:
      return null;
    case "site":
      return "Fewer pages were checked than asked for, because this site has been scanned as many times as WCAG Checker allows in a day.";
    case "daily":
      return "Fewer pages were checked than asked for, because WCAG Checker has run as many scans as it can for now.";
    case "other":
      return "Fewer pages were checked than asked for, because one of WCAG Checker’s limits on scans was reached.";
  }
}

/** Which pages the overview's totals count: the ones whose reports could be read. */
export function checkCountedText(read: number, checked: number): string {
  // True whether the pages failed or their reports couldn't be fetched after they were scanned.
  if (read === 0) return "No page’s report could be read, so there are no totals.";
  if (checked === 1) return "Counted on the one page checked.";
  if (read === checked) return `Counted across all ${checked} pages checked.`;
  return `Counted across the ${plural(read, "page", "pages")} whose ${pluralWord(read, "report", "reports")} could be read, of ${checked} checked.`;
}

/** How many of the pages a fix is on: "On 2 of 4 pages". */
export function checkFixPagesText(on: number, of: number): string {
  return of === 1 ? "On the one page" : `On ${on} of ${plural(of, "page", "pages")}`;
}

/** Why a page that finished can't be shown in the check's overview (lib/check.ts). */
export const CHECK_PAGE_UNREADABLE = {
  fetch: "Its report couldn’t be fetched from the scanner.",
  unfinished: "Its scan didn’t finish.",
} as const;

/**
 * What every report says it is not (HANDOFF §10), word for word as each report's notice, the
 * footer and the landing page say it. The check's overview carries it, as a report does.
 */
export const SCAN_NOTICE = "An automated scan can't show a page is accessible. It shows what was measured.";

/** How a check's page ended when it didn't end in an overview, as its heading says it. */
export type CheckEnd = "not-found" | "unreachable" | "gave-up" | "unexpected";

/** The check's page's headings (components/CheckPage.tsx): while it runs, and each way it can end without an overview. */
export const CHECK_HEADINGS: Record<"running" | "no-id" | CheckEnd, string> = {
  running: "Checking pages",
  "no-id": "No check named",
  "not-found": "No check with this id",
  unreachable: "The scanner can’t be reached",
  "gave-up": "The check is taking longer than it should",
  unexpected: "The scanner’s answer couldn’t be read",
};

/**
 * The overview's heading: how few fixes would clear everything that failed, when they would;
 * otherwise how much failed. Nothing failed is said as nothing *measured* failed.
 */
export function checkHeadline(
  host: string,
  { failed, pages }: { failed: number; pages: number },
  fixes: readonly { clears: boolean; failures: number }[],
): string {
  if (pages === 0) return `No page could be read on ${host}`;
  if (failed === 0) return `Nothing that was measured failed on ${host}`;
  const clearing = fixes.filter((fix) => fix.clears);
  const cleared = clearing.reduce((sum, fix) => sum + fix.failures, 0);
  if (cleared === failed && clearing.length < failed) {
    return `${plural(clearing.length, "fix", "fixes")} would clear all ${failed} failures on ${host}`;
  }
  return `${plural(failed, "failure", "failures")} across ${plural(pages, "page", "pages")} on ${host}`;
}

/** What the check's live region says before the first answer, while the reports come, and when done. */
export const CHECK_LIVE = {
  waiting: "Asking the scanner how the check is going.",
  fetching: "Every page is finished. Fetching their reports.",
  done: "The check is done. The overview is below.",
} as const;

/** What the live region says when the check ended without an overview: its heading, as a sentence. */
export function checkEndedText(end: CheckEnd): string {
  return `${CHECK_HEADINGS[end]}.`;
}

/** Under the running check's address: how long it takes, and what happens. */
export function checkRunningNote(others: number): string {
  return `A check of several pages takes a few minutes: the address you gave is scanned first, then WCAG Checker finds up to ${plural(others, "more page", "more pages")} of the site and scans them, and lists them here.`;
}

/**
 * Sentences with a link in them: the words before the link, the link's words, and after. The
 * component puts the link in; the words are here.
 */
export const CHECK_SENTENCES = {
  keepOpen: {
    before: "Keep this page open: the overview opens here when the check is done. To come back to it later, keep",
    link: "the link to this check",
    after: ".",
  },
  notFound: {
    before:
      "The scanner has no check with this id. The link may be mistyped or cut short, or the check may be more than 30 days old: the scanner keeps each scan for 30 days.",
    link: "Start a new scan",
    after: ".",
  },
  unreachable: {
    before: `${SCAN_UNREACHABLE} It may be down for a moment, so try again in a few minutes. Meanwhile you can`,
    link: "see an example report",
    after: ".",
  },
  noId: {
    before: "This address doesn’t say which check to show: it should end in ?id= and the check’s id.",
    link: "Start a scan on the home page",
    after: ".",
  },
  unavailable: {
    before: "The hosted scan isn’t available on this site yet, so there is no check to show.",
    link: "See an example report",
    after: ".",
  },
} as const;

/** In the overview's table, where a page's counts would be: why there are none. */
export const CHECK_ROW_STATES = {
  failed: "Couldn’t be scanned.",
  unreadable: "Can’t be shown.",
} as const;

/** Why the page stopped asking about a check that never finished. */
export const CHECK_GAVE_UP =
  "The check hasn’t finished after twenty minutes, so this page has stopped asking. The scanner stops any page that runs much longer than two minutes, so something has gone wrong.";

/** The scanner's answer about a check couldn't be read. */
export function checkUnexpectedText(status: number): string {
  return `The scanner answered with something WCAG Checker couldn’t read (HTTP ${status}).`;
}

/**
 * The lead of "What to fix first, across the pages", or why there is nothing in it: nothing failed
 * on the pages that were read, or no page's report could be read at all (which says nothing about
 * whether anything failed, so it must not sound like "nothing failed").
 */
export function checkFixesLead(fixes: number, pagesRead: number): string {
  if (pagesRead === 0) return "No page’s report could be read, so there is nothing to rank.";
  if (fixes === 0) {
    return "Nothing failed on the pages that could be scanned, so there is nothing to fix first. Each page’s report still lists what needs a person to look at.";
  }
  return `${plural(fixes, "fix", "fixes")}, level A first, then the most failures each clears. Each page’s report shows the fix in full, with its colours and the elements it touches.`;
}

/**
 * A merged fix's line under its heading: on how many pages, whether one change clears its
 * failures or only holds them together (a contrast group with no shared colour), and its criteria.
 */
export function checkFixMeta(fix: {
  onPages: number;
  pagesRead: number;
  clears: boolean;
  failures: number;
  criteria: readonly string[];
}): string {
  const verb = fix.clears ? "clears" : "holds";
  const criteria = fix.criteria.map(criterionLabel).join(" and ");
  return `${checkFixPagesText(fix.onPages, fix.pagesRead)} · ${verb} ${plural(fix.failures, "failure", "failures")} · WCAG ${criteria}`;
}

/** The small print the landing page's contrast slider fades (components/ContrastDemo.tsx). */
export const DEMO_TEXT =
  "We’re open Monday to Friday, 9am to 5:30pm. Returns need a receipt and must reach us within 28 days. Closed on bank holidays.";

/** The contrast text of ordinary size needs at AA (1.4.3) and AAA (1.4.6). */
export const CONTRAST_AA = 4.5;
export const CONTRAST_AAA = 7;

/** Which contrast level text of ordinary size reaches at a ratio, for the landing page's slider. */
export function demoVerdict(ratio: number): string {
  if (ratio >= CONTRAST_AAA) return "Reaches the AAA contrast level.";
  if (ratio >= CONTRAST_AA) return "Reaches AA, but not AAA.";
  return "Too faint for AA. People with low vision lose this first.";
}

/** Why text measured below the contrast required isn't counted as failed. */
export const EXEMPT_TEXT = "WCAG doesn’t require contrast here: it is text in a disabled control.";

/** Said to screen readers while a scan is being sent, and when Cloudflare's checkbox must be ticked first. */
export const SCAN_STARTING = "Starting the scan.";
export const SCAN_NEEDS_TICK = "Tick the box under the address to show you’re a person, and the scan will start.";
