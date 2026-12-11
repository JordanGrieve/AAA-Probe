import { describe, expect, it } from "vitest";
import {
  coverageMatches,
  coverageStatusLabel,
  coverageByStatus,
  coverageFound,
  coverageSummary,
  coverageSummaryText,
  rulesRanWords,
} from "@/lib/coverage";
import { COVERAGE_STATUSES } from "@/lib/url-state";
import { fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

describe("coverageSummary", () => {
  it("counts criteria looked at, left for a person, and obsolete", () => {
    const coverage = fixtureJson("audit").coverage;
    // Counted independently of the code under test, from the fixture itself.
    const byStatus = (s: string) => coverage.criteria.filter((c) => c.status === s).length;
    expect(coverage.criteria).toHaveLength(87);
    expect(coverageSummary(coverage)).toEqual({
      looked: byStatus("checked") + byStatus("partly-checked"),
      checked: byStatus("checked"),
      total: 86,
      needPerson: byStatus("not-checked"),
      obsolete: ["4.1.1"],
    });
    expect(coverageSummary(coverage)).toMatchObject({ looked: 34, needPerson: 52 });
  });

  it("adds up: looked at plus left for a person is every criterion that can be checked", () => {
    const summary = coverageSummary(fixtureJson("axe").coverage);
    expect(summary.looked + summary.needPerson).toBe(summary.total);
  });

  it("leads with one honest line, in counts, never a percentage", () => {
    const text = coverageSummaryText(coverageSummary(fixtureJson("audit").coverage));
    expect(text).toBe(
      "Automated checks looked at 34 of 86 WCAG 2.2 criteria at least in part. The other 52 need a person.",
    );
    expect(bannedWordsIn(text, true)).toEqual([]);
  });

  it("counts a changed status", () => {
    const coverage = fixtureJson("audit").coverage;
    const changed = {
      ...coverage,
      criteria: coverage.criteria.map((c) =>
        c.criterion === "1.2.1" ? { ...c, status: "partly-checked" as const } : c,
      ),
    };
    expect(coverageSummary(changed)).toMatchObject({ looked: 35, needPerson: 51, total: 86 });
  });
});

describe("coverage filters", () => {
  const criteria = fixtureJson("audit").coverage.criteria;

  it("filter by status and by level, up to the level chosen", () => {
    expect(
      criteria.filter((c) => coverageMatches(c, { status: "obsolete", level: null })).map((c) => c.criterion),
    ).toEqual(["4.1.1"]);
    const levelA = criteria.filter((c) => coverageMatches(c, { status: null, level: "A" }));
    expect(levelA.length).toBeGreaterThan(0);
    expect(levelA.every((c) => c.level === "A")).toBe(true);
    const upToAa = criteria.filter((c) => coverageMatches(c, { status: null, level: "AA" }));
    expect(upToAa.length).toBe(criteria.filter((c) => c.level !== "AAA").length);
    expect(criteria.filter((c) => coverageMatches(c, { status: null, level: null }))).toHaveLength(87);
  });
});

describe("coverage words", () => {
  it("say each status in words, with no verdict", () => {
    for (const status of COVERAGE_STATUSES) {
      expect(bannedWordsIn(coverageStatusLabel(status), true), status).toEqual([]);
    }
    expect(coverageStatusLabel("not-checked")).toBe("Not checked: needs a person");
  });

  it("names the rules that ran, per tool", () => {
    const contrast = fixtureJson("audit").coverage.criteria.find((c) => c.criterion === "1.4.3")!;
    expect(rulesRanWords(contrast)[0]).toBe("WCAG Checker's contrast check: text-contrast");
    const none = fixtureJson("audit").coverage.criteria.find((c) => c.criterion === "1.2.1")!;
    expect(rulesRanWords(none)).toEqual([]);
  });
});

describe("coverageByStatus", () => {
  it("puts every criterion that can be checked in one of three groups", () => {
    const groups = coverageByStatus(fixtureJson("audit").coverage);
    expect(groups.map((g) => [g.status, g.criteria.length])).toEqual([
      ["checked", 2],
      ["partly-checked", 32],
      ["not-checked", 52],
    ]);
    expect(groups.flatMap((g) => g.criteria).some((c) => c.criterion === "4.1.1")).toBe(false);
  });
});

describe("coverageFound", () => {
  it("says what was found for a criterion, or why nothing was", () => {
    const criteria = fixtureJson("audit").coverage.criteria;
    const found = (number: string) => coverageFound(criteria.find((c) => c.criterion === number)!);
    expect(found("1.4.3")).toBe("6 failed, 2 for a person to decide");
    expect(found("1.1.1")).toBe("no findings");
    expect(found("1.2.1")).toBe("not checked by automation");
    expect(found("4.1.1")).toBe("nothing to check");
  });
});
