// HANDOFF §10: the viewer never gives a verdict. No "compliant", no "passes", no "accessible"
// as a verdict, no score, no badge, no percentage. Shared by the source scan (Vitest) and the
// built-page scan (Playwright).

export const BANNED_WORDS: { pattern: RegExp; why: string }[] = [
  { pattern: /\bcomplian(t|ce)\b/i, why: "a compliance claim" },
  { pattern: /\bconform(s|ant|ance)?\b/i, why: "a conformance claim" },
  { pattern: /\bpass(es|ed|ing)?\b/i, why: "a pass verdict" },
  { pattern: /\baccessible\b/i, why: "'accessible' as a verdict" },
  { pattern: /\bscor(e|es|ed|ing)\b/i, why: "a score" },
  { pattern: /\bbadges?\b/i, why: "a badge" },
];

/** A percentage in text people read: "87%" or "87 %". */
export const PERCENTAGE = /\d\s*%/;

/**
 * The only sentence allowed to say "accessible": the report's own notice, which says a scan
 * can't show it. Every fixture carries it.
 */
export const ALLOWED_SENTENCES = ["An automated scan can't show a page is accessible."];

/** Every banned word in `text`, with the line it is on, after removing the allowed sentences. */
export function bannedWordsIn(text: string, checkPercentages: boolean): string[] {
  let cleaned = text;
  for (const sentence of ALLOWED_SENTENCES) {
    cleaned = cleaned.split(sentence).join(" ");
  }
  const hits: string[] = [];
  cleaned.split("\n").forEach((line, index) => {
    for (const { pattern, why } of BANNED_WORDS) {
      const match = pattern.exec(line);
      if (match !== null) hits.push(`line ${index + 1}: "${match[0]}" (${why}): ${line.trim()}`);
    }
    if (checkPercentages) {
      const match = PERCENTAGE.exec(line);
      if (match !== null) hits.push(`line ${index + 1}: "${match[0]}" (a percentage): ${line.trim()}`);
    }
  });
  return hits;
}
