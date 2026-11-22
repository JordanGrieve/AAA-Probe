import { describe, expect, it } from "vitest";
import {
  NOT_TESTED_REASONS,
  describeColour,
  formatRatio,
  formatScanDate,
  humanLookAt,
  levelLimitLabel,
  levelsWords,
  notTestedReason,
  ownersWords,
  rateLimitedText,
  refusedText,
  SCAN_FAILURES,
} from "@/lib/words";
import { FAILURE_CODES } from "@/lib/scan-api";
import { fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

describe("the hosted scan's wording", () => {
  it("has a different plain sentence for every failure code, with no verdict words", () => {
    const sentences = FAILURE_CODES.map((code) => SCAN_FAILURES[code]);
    expect(new Set(sentences).size).toBe(FAILURE_CODES.length);
    for (const sentence of sentences) {
      expect(sentence).toMatch(/^[A-Z].*\.$/);
      expect(bannedWordsIn(sentence, true)).toEqual([]);
    }
  });

  it("says how long to wait after too many scans", () => {
    expect(rateLimitedText(30)).toBe("Too many scans have been started from your address. Try again in 30 seconds.");
    expect(rateLimitedText(1)).toBe("Too many scans have been started from your address. Try again in 1 second.");
    expect(rateLimitedText(0)).toBe("Too many scans have been started from your address. Try again in 1 second.");
    expect(rateLimitedText(600)).toBe("Too many scans have been started from your address. Try again in 10 minutes.");
    expect(rateLimitedText(null)).toBe("Too many scans have been started from your address. Try again in a few minutes.");
  });

  it("explains a refused address when the service sent no message", () => {
    expect(refusedText("invalid-url")).toMatch(/^That isn't an address Probe can scan\./);
    expect(refusedText("blocked-address")).toMatch(/private network/);
  });
});

describe("levelsWords", () => {
  it("names one level, or lists several in a sentence", () => {
    expect(levelsWords(["AA"])).toBe("level AA");
    expect(levelsWords(["A", "AA"])).toBe("levels A and AA");
    expect(levelsWords(["A", "AA", "AAA"])).toBe("levels A, AA and AAA");
    expect(levelsWords([])).toBe("no level");
  });
});

describe("ownersWords", () => {
  it("lists owners in a sentence", () => {
    expect(ownersWords(["design"])).toBe("Design");
    expect(ownersWords(["development", "content"])).toBe("Development and content");
    expect(ownersWords(["design", "development", "content"])).toBe("Design, development and content");
    expect(ownersWords([])).toBe("");
  });
});

describe("not-tested reasons", () => {
  it("explain visually hidden text as screen-reader text with no contrast to measure", () => {
    expect(notTestedReason("visually-hidden")).toContain("Screen-reader text");
    expect(notTestedReason("visually-hidden")).toContain("not drawn on screen, and it has no contrast to measure");
  });

  it("have a title and an explanation with no verdict words, for every reason", () => {
    for (const [reason, words] of Object.entries(NOT_TESTED_REASONS)) {
      expect(words.title, reason).not.toBe("");
      expect(bannedWordsIn(`${words.title}\n${words.explanation}`, true), reason).toEqual([]);
    }
  });
});

describe("humanLookAt", () => {
  it("says what a person should look at, for each reason", () => {
    const [opacity, gradient] = fixtureJson("audit").needsHuman;
    expect(opacity?.reason).toBe("opacity-group-ground");
    expect(gradient?.reason).toBe("non-uniform-ground");
    expect(humanLookAt(opacity!)).toContain("colour picker");
    expect(humanLookAt(gradient!)).toContain("lightest and darkest");
  });
});

describe("levelLimitLabel", () => {
  it("says the levels included", () => {
    expect(levelLimitLabel(null)).toBe("All levels (A, AA and AAA)");
    expect(levelLimitLabel("AA")).toBe("A and AA");
    expect(levelLimitLabel("A")).toBe("A only");
  });
});

describe("formatRatio", () => {
  it("rounds down, never up", () => {
    expect(formatRatio(6.999)).toBe("6.99:1");
    expect(formatRatio(4.478089453577214)).toBe("4.47:1");
    expect(formatRatio(7.004729208035935)).toBe("7.00:1");
  });

  it("isn't thrown by binary rounding error", () => {
    // 4.35 * 100 is 434.99999999999994 in floating point.
    expect(formatRatio(4.35)).toBe("4.35:1");
    expect(formatRatio(21)).toBe("21.00:1");
  });
});

describe("describeColour", () => {
  it("writes an 8-digit hex's alpha as an opacity", () => {
    expect(describeColour("#00000033")).toBe("#000000 at opacity 0.20");
    expect(describeColour("#ffffff80")).toBe("#ffffff at opacity 0.50");
    expect(describeColour("#9397ab")).toBe("#9397ab");
  });
});

describe("formatScanDate", () => {
  it("writes the time in UTC, the same everywhere", () => {
    expect(formatScanDate("2026-11-21T21:35:54.020155900Z")).toBe("21 November 2026, 21:35 UTC");
    expect(formatScanDate("2026-01-02T03:04:05Z")).toBe("2 January 2026, 03:04 UTC");
  });

  it("shows a time it can't read as it was given", () => {
    expect(formatScanDate("yesterday")).toBe("yesterday");
  });
});
