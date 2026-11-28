import { describe, expect, it } from "vitest";
import { coverageSummary } from "@/lib/coverage";
import { countsFor } from "@/lib/derive";
import { criteriaLine, frameLabel, isWebAddress, overviewSentence, reportSource } from "@/lib/overview";
import { fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

describe("overviewSentence", () => {
  it("says nothing failed, with what still needs a person and what wasn't tested", () => {
    expect(overviewSentence({ failed: 0, needsHuman: 1, notTested: 31 })).toBe(
      "Nothing WCAG Checker measured failed. 1 finding needs a person to judge, and 31 pieces of text weren't tested, each with a reason.",
    );
  });

  it("counts failures, in the singular and the plural", () => {
    expect(overviewSentence({ failed: 1, needsHuman: 2, notTested: 1 })).toBe(
      "WCAG Checker found 1 failure in what it measured. 2 findings need a person to judge, and 1 piece of text wasn't tested, with its reason.",
    );
    expect(overviewSentence({ failed: 7, needsHuman: 0, notTested: 0 })).toBe(
      "WCAG Checker found 7 failures in what it measured. Nothing needs a person to judge, and every piece of text found was measured.",
    );
  });

  it("says each zero in words, never as a result", () => {
    const all = overviewSentence({ failed: 0, needsHuman: 0, notTested: 0 });
    expect(all).toBe(
      "Nothing WCAG Checker measured failed. Nothing needs a person to judge, and every piece of text found was measured.",
    );
    expect(bannedWordsIn(all, true)).toEqual([]);
  });

  it("matches the example report's counts", () => {
    const counts = countsFor(fixtureJson("audit"));
    expect(
      overviewSentence({
        failed: counts.failed.total,
        needsHuman: counts.needsHuman.total,
        notTested: counts.notTested.total,
      }),
    ).toBe(
      "WCAG Checker found 7 failures in what it measured. 4 findings need a person to judge, and 1 piece of text wasn't tested, with its reason.",
    );
  });
});

describe("criteriaLine", () => {
  it("says how many criteria only a person can check, from the report's coverage", () => {
    expect(criteriaLine(coverageSummary(fixtureJson("audit").coverage))).toBe(
      "And 52 of the 86 WCAG 2.2 criteria can only be checked by a person.",
    );
    expect(criteriaLine({ looked: 0, total: 86, needPerson: 1, obsolete: [] })).toBe(
      "And 1 of the 86 WCAG 2.2 criteria can only be checked by a person.",
    );
  });

  it("still sends a person to the notes when automation looked at every criterion", () => {
    expect(criteriaLine({ looked: 86, total: 86, needPerson: 0, obsolete: [] })).toBe(
      "And automated checks looked at each of the 86 WCAG 2.2 criteria at least in part: a person still checks what each one's note says.",
    );
  });
});

describe("the header's words", () => {
  it("says where the report came from", () => {
    expect(reportSource("example/audit")).toBe("Report · example");
    expect(reportSource("scan/00000000-0000-4000-8000-000000000001")).toBe(
      "Report · scanned by WCAG Checker's hosted scanner",
    );
    expect(reportSource("page-001")).toBe("Report · opened from a file, in this browser");
  });

  it("offers to open web addresses only", () => {
    expect(isWebAddress("https://example.com/")).toBe(true);
    expect(isWebAddress("http://127.0.0.1:8000/x")).toBe(true);
    expect(isWebAddress("file:///probe/test-pages/pages/audit.html")).toBe(false);
    expect(isWebAddress("javascript:alert(1)")).toBe(false);
    expect(isWebAddress("not a url")).toBe(false);
  });

  it("names the screenshot's frame by host, or by file name", () => {
    expect(frameLabel("https://shop.example.com/a/b?c=d")).toBe("shop.example.com");
    expect(frameLabel("file:///probe/test-pages/pages/audit.html")).toBe("audit.html");
  });
});
