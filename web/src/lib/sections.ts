// Which part of the report is being read, for the report's navigation to mark.

/** The headings the navigation's links go to, in the order they come in the report. */
export const SECTIONS = ["report-heading", "fix-first-heading", "findings-heading", "coverage-heading"] as const;

/** How far down the window (a fraction of its height) a heading must have scrolled to count as read. */
export const READING_LINE = 0.3;

/**
 * The id of the section being read: the last heading at or above the reading line, or the first
 * heading when none is. Scrolled to the very bottom, the last section counts, since its heading
 * may never reach the line. Headings not on the page (a finding is open) are left out of `tops`.
 */
export function sectionOnScreen(tops: { id: string; top: number }[], windowHeight: number, atBottom: boolean): string {
  const last = tops[tops.length - 1];
  if (atBottom && last !== undefined) return last.id;
  let current: string = tops[0]?.id ?? SECTIONS[0];
  for (const { id, top } of tops) {
    if (top <= windowHeight * READING_LINE) current = id;
  }
  return current;
}
