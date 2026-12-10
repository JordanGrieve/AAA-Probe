import { describe, expect, it } from "vitest";
import {
  NOT_TESTED_REASONS,
  colourCode,
  colourWords,
  plural,
  pluralWord,
  truncate,
  formatRatio,
  formatScanDate,
  humanLookAt,
  levelLimitLabel,
  levelsWords,
  notTestedReason,
  ownersWords,
  BOT_CHECK_FAILED,
  privacyText,
  rateLimitedText,
  refusedText,
  SCAN_FAILURES,
  SCAN_FAILURE_OPTIONS,
  SCAN_STOPS,
} from "@/lib/words";
import { FAILURE_CODES, RATE_LIMITS } from "@/lib/scan-api";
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

  it("says what to do about every failure code, each way on with its reason and no verdict words", () => {
    for (const code of FAILURE_CODES) {
      const options = SCAN_FAILURE_OPTIONS[code];
      expect(options.length, code).toBeGreaterThan(0);
      // The titles are the list's keys on the page.
      expect(new Set(options.map((option) => option.title)).size, code).toBe(options.length);
      for (const { title, detail } of options) {
        expect(title, code).toMatch(/^[A-Z].*[^.]$/);
        expect(detail, code).toMatch(/^[A-Z].*\.$/);
        expect(bannedWordsIn(`${title}\n${detail}`, true), code).toEqual([]);
      }
    }
  });

  it("shows a failed scan stopping at one step, and claims no step its reason doesn't make certain", () => {
    for (const code of FAILURE_CODES) {
      const { done, stopped, notDone } = SCAN_STOPS[code];
      const labels = [...done, stopped, ...notDone];
      // The labels are the list's keys on the page.
      expect(new Set(labels).size, code).toBe(labels.length);
      expect(labels[0], code).toBe("Queued");
      expect(bannedWordsIn(labels.join(" "), true), code).toEqual([]);
    }
    // The service doesn't say which step these reached.
    expect(SCAN_STOPS.timeout.stopped).toBe("Loading and measuring page");
    expect(SCAN_STOPS.internal).toEqual({ done: ["Queued"], stopped: "Scanning page", notDone: [] });
    // These can end before the browser starts: an address checked again when the scan begins, or the
    // two minutes running out while it starts. A bot check is only seen in a browser.
    for (const code of ["blocked-address", "load-failed", "timeout", "internal"] as const) {
      expect(SCAN_STOPS[code].done, code).not.toContain("Starting browser");
    }
    expect(SCAN_STOPS["site-blocked"]).toEqual({
      done: ["Queued", "Starting browser"],
      stopped: "Loading page",
      notDone: ["Measuring"],
    });
  });

  it("says how long to wait after too many scans", () => {
    expect(rateLimitedText(30)).toBe("Too many scans have been started from your address. Try again in 30 seconds.");
    expect(rateLimitedText(1)).toBe("Too many scans have been started from your address. Try again in 1 second.");
    expect(rateLimitedText(0)).toBe("Too many scans have been started from your address. Try again in 1 second.");
    expect(rateLimitedText(600)).toBe("Too many scans have been started from your address. Try again in 10 minutes.");
    expect(rateLimitedText(null)).toBe(
      "Too many scans have been started from your address. Try again in a few minutes.",
    );
    expect(rateLimitedText(5400)).toBe("Too many scans have been started from your address. Try again in 90 minutes.");
    expect(rateLimitedText(5401)).toBe("Too many scans have been started from your address. Try again in 2 hours.");
  });

  it("says which limit refused a scan, and that a day's limit lasts until tomorrow", () => {
    expect(rateLimitedText(7200, "site")).toBe(
      "This site has been scanned as many times as WCAG Checker allows in a day. Try again in 2 hours.",
    );
    expect(rateLimitedText(36000, "daily")).toBe(
      "WCAG Checker has run as many scans as it can today. Try again in 10 hours.",
    );
    expect(rateLimitedText(60, "busy")).toBe("WCAG Checker is busy with other scans. Try again in 60 seconds.");
    expect(rateLimitedText(null, "site")).toBe(
      "This site has been scanned as many times as WCAG Checker allows in a day. Try again tomorrow.",
    );
    expect(rateLimitedText(null, "daily")).toBe(
      "WCAG Checker has run as many scans as it can today. Try again tomorrow.",
    );
    for (const limit of RATE_LIMITS) expect(bannedWordsIn(rateLimitedText(3600, limit), true)).toEqual([]);
    expect(bannedWordsIn(BOT_CHECK_FAILED, true)).toEqual([]);
  });

  it("never promises no third-party requests once the scan form loads Cloudflare's bot check", () => {
    expect(privacyText(false, false)).toBe(
      "No analytics or third-party requests, and the prompt for your agent is made here in your browser.",
    );
    expect(privacyText(true, false)).toMatch(/^No analytics or third-party requests, .* only the address you type\.$/);
    const withBotCheck = privacyText(true, true);
    expect(withBotCheck).not.toContain("third-party");
    expect(withBotCheck).toContain("Cloudflare Turnstile");
    expect(bannedWordsIn(withBotCheck, true)).toEqual([]);
  });

  it("explains a refused address when the service sent no message", () => {
    expect(refusedText("invalid-url")).toMatch(/^That isn't an address WCAG Checker can scan\./);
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

describe("colourCode", () => {
  it("writes an 8-digit hex's alpha as an opacity, for developers", () => {
    expect(colourCode("#00000033")).toBe("#000000 at opacity 0.20");
    expect(colourCode("#ffffff80")).toBe("#ffffff at opacity 0.50");
    expect(colourCode("#9397ab")).toBe("#9397ab");
    expect(colourCode("#ffffffff")).toBe("#ffffff");
    expect(colourCode("not a colour")).toBe("not a colour");
  });
});

describe("colourWords", () => {
  it("writes the name first and keeps the exact value for developers", () => {
    expect(colourWords("#9397ab")).toBe("blue-grey (#9397ab)");
    expect(colourWords("#FFFFFF")).toBe("white (#ffffff)");
  });

  it("says how see-through a colour is, with the opacity as CSS writes it, never as a percentage", () => {
    expect(colourWords("#ffffff7e")).toBe("white (#ffffff) at opacity 0.49, about half see-through");
    expect(colourWords("#00000033")).toBe("black (#000000) at opacity 0.20, mostly see-through");
    expect(colourWords("#0000001a")).toBe("black (#000000) at opacity 0.10, almost invisible");
    expect(colourWords("#777777cc")).toBe("grey (#777777) at opacity 0.80, slightly see-through");
    for (const hex of ["#ffffff7e", "#00000033", "#9397ab", "#777777cc"]) {
      expect(bannedWordsIn(colourWords(hex), true), hex).toEqual([]);
    }
  });

  it("writes an 8-digit colour that is solid the same as a 6-digit one", () => {
    expect(colourWords("#9397abff")).toBe(colourWords("#9397ab"));
  });

  it("gives back text that isn't a colour as it is", () => {
    expect(colourWords("transparent")).toBe("transparent");
  });

  it("names every colour in the example reports", () => {
    for (const name of ["audit", "axe", "fix-groups", "reveal"] as const) {
      const report = fixtureJson(name);
      const colours = [
        ...report.failed.flatMap((f) => [f.ink, f.ground]),
        ...report.needsHuman.flatMap((f) => [f.ink, f.worstGround]),
      ];
      for (const colour of colours) {
        expect(colourWords(colour), colour).toMatch(/^[a-z][a-z -]* \(#[0-9a-f]{6}\)/);
      }
    }
  });
});

describe("plural and pluralWord", () => {
  it("writes the count with the word that goes with it", () => {
    expect(plural(1, "failure", "failures")).toBe("1 failure");
    expect(plural(0, "failure", "failures")).toBe("0 failures");
    expect(plural(2, "failure", "failures")).toBe("2 failures");
  });

  it("gives the word alone, for a number drawn apart from it or a verb that agrees with it", () => {
    expect(pluralWord(1, "finding", "findings")).toBe("finding");
    expect(pluralWord(0, "finding", "findings")).toBe("findings");
    expect(pluralWord(3, "is", "are")).toBe("are");
    expect(pluralWord(1, "it", "them")).toBe("it");
  });
});

describe("truncate", () => {
  it("cuts long text at a word, with an ellipsis", () => {
    expect(truncate("Grey 777 on white, revealed at the very bottom.", 30)).toBe("Grey 777 on white, revealed…");
    expect(truncate("  short   text ", 30)).toBe("short text");
    expect(truncate("abcdefghijklmnopqrstuvwxyz", 10)).toBe("abcdefghij…");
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
