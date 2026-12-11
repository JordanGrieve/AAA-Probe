import { describe, expect, it } from "vitest";
import { coverageSummary } from "@/lib/coverage";
import { problemGrid } from "@/lib/charts";
import {
  reportTitle,
  criteriaLine,
  frameLabel,
  isWebAddress,
  overviewHeadline,
  overviewSentence,
  problemsLead,
  reportSource,
  shownAddress,
} from "@/lib/overview";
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
});

describe("overviewHeadline", () => {
  it("counts the failures and what a person should look at, in the singular and the plural", () => {
    expect(overviewHeadline({ failed: 7, needsHuman: 4 })).toBe(
      "This page has 7 failures, and 4 things a person should look at",
    );
    expect(overviewHeadline({ failed: 1, needsHuman: 1 })).toBe(
      "This page has 1 failure, and 1 thing a person should look at",
    );
    expect(overviewHeadline({ failed: 2, needsHuman: 0 })).toBe("This page has 2 failures");
  });

  it("says nothing that was measured failed, never that the page is fine", () => {
    const some = overviewHeadline({ failed: 0, needsHuman: 3 });
    expect(some).toBe("Nothing that was measured failed, and there are 3 things a person should look at");
    expect(overviewHeadline({ failed: 0, needsHuman: 1 })).toBe(
      "Nothing that was measured failed, and there is 1 thing a person should look at",
    );
    const none = overviewHeadline({ failed: 0, needsHuman: 0 });
    expect(none).toBe("Nothing that was measured failed");
    expect(bannedWordsIn(`${some} ${none}`, true)).toEqual([]);
  });
});

describe("criteriaLine", () => {
  it("says how many criteria a scan reaches, and how many only a person can check", () => {
    expect(criteriaLine(coverageSummary(fixtureJson("audit").coverage))).toBe(
      "Of the 86 WCAG 2.2 criteria, a scan checks 2 and partly checks 32. The other 52 need a person.",
    );
    expect(criteriaLine({ looked: 85, checked: 5, total: 86, needPerson: 1, obsolete: [] })).toBe(
      "Of the 86 WCAG 2.2 criteria, a scan checks 5 and partly checks 80. The other 1 needs a person.",
    );
  });

  it("still sends a person to the notes when automation looked at every criterion", () => {
    expect(criteriaLine({ looked: 86, checked: 2, total: 86, needPerson: 0, obsolete: [] })).toBe(
      "Of the 86 WCAG 2.2 criteria, a scan checks 2 and partly checks 84. A person still checks what each one's note says.",
    );
  });
});

describe("problemsLead", () => {
  const lead = (name: "audit" | "axe", allFaintText = false) => {
    const { strong, then } = problemsLead(problemGrid(fixtureJson(name)), allFaintText);
    return `${strong} ${then}`;
  };

  it("says what the failures have in common, and the lowest level with any", () => {
    expect(lead("audit", true)).toBe("All 7 failures are text that’s too faint. Start with the 6 at level AA.");
    expect(lead("audit")).toBe("All 7 failures are under Perceivable. Start with the 6 at level AA.");
    expect(lead("axe")).toBe("3 of the 5 failures are under Perceivable. Start with the 4 at level A.");
  });

  it("says when nothing that was measured failed, and points to what is left", () => {
    const report = { ...fixtureJson("reveal"), failed: [], fixGroups: [] };
    const { strong, then } = problemsLead(problemGrid(report), false);
    expect(strong).toBe("Nothing that was measured failed.");
    expect(then).toBe("What is left is for a person to check.");
    expect(bannedWordsIn(`${strong} ${then}`, true)).toEqual([]);
  });

  it("says one failure in the singular", () => {
    const report = fixtureJson("audit");
    const one = { ...report, failed: report.failed.slice(0, 1) };
    expect(problemsLead(problemGrid(one), true)).toEqual({
      strong: "The one failure is text that’s too faint.",
      then: "Start with it at level AA.",
    });
  });
});

describe("the header's words", () => {
  it("says where the report came from", () => {
    expect(reportSource("example/audit")).toBe("Report · example");
    expect(reportSource("scan/00000000-0000-4000-8000-000000000001")).toBe(
      "Report · scanned by WCAG Checker's hosted scanner",
    );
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

describe("shownAddress", () => {
  it("leaves out https:// and a lone / at the end, and nothing else", () => {
    expect(shownAddress("https://www.example.com/")).toBe("www.example.com");
    expect(shownAddress("https://www.example.com/work/")).toBe("www.example.com/work/");
    expect(shownAddress("https://example.com/?to=https://a.test/")).toBe("example.com/?to=https://a.test/");
    expect(shownAddress("http://example.com/a")).toBe("http://example.com/a");
    expect(shownAddress("not a url")).toBe("not a url");
  });
});

describe("reportTitle", () => {
  it("is the page's own title, or its address when it has none", () => {
    const target = fixtureJson("audit").target;
    expect(reportTitle({ target: { ...target, title: " A page " } })).toBe("A page");
    expect(reportTitle({ target: { ...target, title: "  " } })).toBe(target.finalUrl);
  });
});
