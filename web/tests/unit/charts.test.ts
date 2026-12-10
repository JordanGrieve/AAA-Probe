import { describe, expect, it } from "vitest";
import { barLength, measuredBars, principleOf, problemGrid, topFixes, type ProblemRow } from "@/lib/charts";
import { countsFor } from "@/lib/derive";
import type { Report } from "@/lib/report";
import { FIXTURE_NAMES, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

/** Every failure in a fixture, counted straight from the JSON rather than through the viewer's lists. */
function failureCount(report: Report): number {
  return (
    report.failed.length +
    (report.axe?.failed.length ?? 0) +
    (report.interaction?.failed.length ?? 0) +
    (report.reflow?.failed.length ?? 0)
  );
}

const values = (bars: { key: string; value: number }[]) => Object.fromEntries(bars.map((b) => [b.key, b.value]));

describe("measuredBars", () => {
  it("is the three counts, in order, with their names", () => {
    expect(measuredBars(fixtureJson("audit"))).toEqual([
      { key: "failed", label: "Failed", value: 7 },
      { key: "needs-human", label: "Needs a human", value: 4 },
      { key: "not-tested", label: "Not tested", value: 1 },
    ]);
  });

  it.each(FIXTURE_NAMES)("matches the counts for %s", (name) => {
    const report = fixtureJson(name);
    const counts = countsFor(report);
    expect(values(measuredBars(report))).toEqual({
      failed: counts.failed.total,
      "needs-human": counts.needsHuman.total,
      "not-tested": counts.notTested.total,
    });
  });
});

describe("principleOf", () => {
  it("is the first digit of a WCAG criterion", () => {
    expect(principleOf("1.4.3")).toBe("1");
    expect(principleOf("2.4.11")).toBe("2");
    expect(principleOf("3.3.8")).toBe("3");
    expect(principleOf("4.1.2")).toBe("4");
  });

  it("is null for anything that isn't one of the four", () => {
    expect(principleOf("5.1.1")).toBeNull();
    expect(principleOf("")).toBeNull();
    expect(principleOf("best-practice")).toBeNull();
  });
});

/** Each row of the grid as "failed/to check" at A, AA and AAA. */
const cellsOf = (grid: ProblemRow[]) =>
  Object.fromEntries(grid.map((row) => [row.key, row.cells.map((c) => `${c.failed}/${c.toCheck}`).join(" ")]));

const sumOf = (grid: ProblemRow[], count: "failed" | "toCheck") =>
  grid.reduce((sum, row) => sum + row.cells.reduce((n, cell) => n + cell[count], 0), 0);

describe("problemGrid", () => {
  it("places each failure and each thing to check by its first criterion's principle, at its lowest level", () => {
    expect(cellsOf(problemGrid(fixtureJson("audit")))).toEqual({
      "1": "0/2 6/2 1/0",
      "2": "0/0 0/0 0/0",
      "3": "0/0 0/0 0/0",
      "4": "0/0 0/0 0/0",
    });
    expect(problemGrid(fixtureJson("audit")).map((row) => row.name)).toEqual([
      "Perceivable",
      "Operable",
      "Understandable",
      "Robust",
    ]);
  });

  it("counts one listed against two principles once, by its first criterion", () => {
    const report = fixtureJson("axe");
    const axe = report.axe!;
    const first = axe.failed[0]!;
    // The first finding is 4.1.2 (Robust); made 2.4.4 then 4.1.2, it moves to Operable only.
    expect(first.about.criteria).toEqual(["4.1.2"]);
    const moved: Report = {
      ...report,
      axe: {
        ...axe,
        failed: [{ ...first, about: { ...first.about, criteria: ["2.4.4", "4.1.2"] } }, ...axe.failed.slice(1)],
      },
    };
    const failedIn = (grid: ProblemRow[], key: string) =>
      grid.find((row) => row.key === key)!.cells.reduce((n, cell) => n + cell.failed, 0);
    expect(failedIn(problemGrid(moved), "2")).toBe(failedIn(problemGrid(report), "2") + 1);
    expect(failedIn(problemGrid(moved), "4")).toBe(failedIn(problemGrid(report), "4") - 1);
    expect(sumOf(problemGrid(moved), "failed")).toBe(failureCount(moved));
  });

  it("adds a row for what has no WCAG criterion, only when there is some", () => {
    const report = fixtureJson("axe");
    expect(problemGrid(report).map((row) => row.key)).toEqual(["1", "2", "3", "4"]);
    const axe = report.axe!;
    const first = axe.failed[0]!;
    const none: Report = {
      ...report,
      // The schema asks for at least one criterion; this one isn't a WCAG number.
      axe: {
        ...axe,
        failed: [{ ...first, about: { ...first.about, criteria: ["best-practice"] } }, ...axe.failed.slice(1)],
      },
    };
    expect(problemGrid(none).at(-1)).toMatchObject({ key: "none", name: "No WCAG criterion given" });
    expect(sumOf(problemGrid(none), "failed")).toBe(failureCount(none));
  });

  it.each(FIXTURE_NAMES)("adds up to the counts in %s, leaving exempt text out", (name) => {
    const report = fixtureJson(name);
    expect(sumOf(problemGrid(report), "failed")).toBe(failureCount(report));
    expect(sumOf(problemGrid(report), "toCheck")).toBe(countsFor(report).needsHuman.total);
  });
});

describe("topFixes", () => {
  it("lists the groups one change clears, most failures first, and counts the rest", () => {
    const report = fixtureJson("fix-groups");
    const top = topFixes(report);
    expect(top.bars.map((b) => [b.key, b.value, b.level])).toEqual([
      ["contrast-9397ab-aaa", 8, "AAA"],
      ["contrast-9184d9-aaa", 3, "AAA"],
    ]);
    expect(top.bars[0]!.label).toBe("Lighten blue-grey text #9397ab to #abb0c4 (AAA)");
    expect(top.bars[0]!.group.affected).toBe("“Work”, “About”, “Built by hand” and 5 more");
    // contrast-777777-aa (no one colour works on every background) and contrast-8a8fa5-aaa (the
    // shared colour failed verification) hold failures, but no one change clears them.
    expect(top.noSingleFix).toBe(2);
    expect(top.more).toBe(0);
  });

  it("keeps the engine's order between groups that clear the same number", () => {
    const report = fixtureJson("axe");
    expect(topFixes(report).bars.map((b) => [b.key, b.value])).toEqual([
      ["axe-rule-image-alt", 2],
      ["axe-rule-button-name", 1],
      ["axe-rule-label", 1],
      ["contrast-aaaaaa-aa", 1],
    ]);
  });

  it("stops at the limit and says how many more there are", () => {
    const top = topFixes(fixtureJson("axe"), 2);
    expect(top.bars.map((b) => b.key)).toEqual(["axe-rule-image-alt", "axe-rule-button-name"]);
    expect(top.more).toBe(2);
  });

  it("is empty when there are no fix groups", () => {
    expect(topFixes({ ...fixtureJson("reveal"), fixGroups: [] })).toEqual({ bars: [], more: 0, noSingleFix: 0 });
  });
});

describe("barLength", () => {
  it("is the value over what it is out of", () => {
    expect(barLength(8, 8)).toBe(1);
    expect(barLength(2, 8)).toBe(0.25);
  });

  it("is 0 when there is nothing to draw, and never more than the whole", () => {
    expect(barLength(0, 8)).toBe(0);
    expect(barLength(3, 0)).toBe(0);
    expect(barLength(9, 8)).toBe(1);
  });
});

describe("chart labels", () => {
  it.each(FIXTURE_NAMES)("have no verdict words for %s", (name) => {
    const report = fixtureJson(name);
    const labels = [
      ...measuredBars(report).map((b) => b.label),
      ...problemGrid(report).flatMap((row) => [row.name, row.question]),
      ...topFixes(report).bars.map((b) => b.label),
    ];
    expect(bannedWordsIn(labels.join("\n"), true)).toEqual([]);
  });
});
