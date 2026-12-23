// The accessibility statement's dated facts (src/lib/statement.ts) agree with the screen reader
// passes written up in SCREEN-READER.md, whose newest is first.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { SCREEN_READER_RUN, STATEMENT_PREPARED_TEXT } from "../../src/lib/statement";

const passes = readFileSync(resolve(__dirname, "../../SCREEN-READER.md"), "utf8")
  .split(/\r?\n/)
  .filter((line) => line.startsWith("## "));

describe("the accessibility statement's facts", () => {
  it("names the newest screen reader pass: its date, reader and system", () => {
    const newest = /^## (\d{1,2} [A-Z][a-z]+ \d{4})\b.*: (\w+) [\d.]+ with .* on (.+)$/.exec(passes[0]!);
    expect(newest, passes[0]).not.toBeNull();
    expect(SCREEN_READER_RUN).toEqual({ date: newest![1], reader: newest![2], system: newest![3] });
  });

  it("names every screen reader used so far, so “only NVDA” stays true", () => {
    for (const pass of passes) expect(pass).toContain(`: ${SCREEN_READER_RUN.reader} `);
  });

  it("was prepared on or after that pass", () => {
    expect(Date.parse(STATEMENT_PREPARED_TEXT)).toBeGreaterThanOrEqual(Date.parse(SCREEN_READER_RUN.date));
  });
});
