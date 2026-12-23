// The facts the accessibility statement (app/accessibility/page.tsx) gives with a date or a
// version. tests/unit/statement.test.ts checks the screen reader ones against the newest run
// written up in SCREEN-READER.md, so a newer one can't leave the statement behind.

/** When the statement was last prepared, as the page writes it. Change it with the words. */
export const STATEMENT_PREPARED_TEXT = "23 December 2026";

/** The newest screen reader run-through: when it was, and with what. */
export const SCREEN_READER_RUN = {
  date: "10 December 2026",
  reader: "NVDA",
  system: "Windows 11",
} as const;
