import { describe, expect, it } from "vitest";
import {
  barLength,
  barTotal,
  coverageBars,
  DONUT_CIRCUMFERENCE,
  DONUT_GAP,
  donutArcs,
  failuresByLevel,
  failuresByPrinciple,
  measuredBars,
  principleOf,
  topFixes,
} from "@/lib/charts";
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

  it.each(FIXTURE_NAMES)("matches the count cards for %s", (name) => {
    const report = fixtureJson(name);
    const counts = countsFor(report);
    expect(values(measuredBars(report))).toEqual({
      failed: counts.failed.total,
      "needs-human": counts.needsHuman.total,
      "not-tested": counts.notTested.total,
    });
  });
});

describe("failuresByLevel", () => {
  it("counts contrast at AA when 1.4.3 is missed and AAA otherwise, and axe-core at its rule's level", () => {
    expect(values(failuresByLevel(fixtureJson("audit")))).toEqual({ A: 0, AA: 6, AAA: 1 });
    expect(values(failuresByLevel(fixtureJson("axe")))).toEqual({ A: 4, AA: 1, AAA: 0 });
    expect(values(failuresByLevel(fixtureJson("fix-groups")))).toEqual({ A: 0, AA: 2, AAA: 13 });
  });

  it("shows every level, even with nothing failed", () => {
    const report = { ...fixtureJson("reveal"), failed: [], fixGroups: [] };
    expect(failuresByLevel(report)).toEqual([
      { key: "A", label: "Level A", value: 0 },
      { key: "AA", label: "Level AA", value: 0 },
      { key: "AAA", label: "Level AAA", value: 0 },
    ]);
  });

  it.each(FIXTURE_NAMES)("adds up to the failures in %s, leaving exempt text out", (name) => {
    const report = fixtureJson(name);
    expect(barTotal(failuresByLevel(report))).toBe(failureCount(report));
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

describe("failuresByPrinciple", () => {
  it("counts each failure under its first criterion's principle", () => {
    expect(failuresByPrinciple(fixtureJson("axe"))).toEqual([
      { key: "1", label: "1. Perceivable", value: 3 },
      { key: "2", label: "2. Operable", value: 0 },
      { key: "3", label: "3. Understandable", value: 0 },
      { key: "4", label: "4. Robust", value: 2 },
    ]);
  });

  it("counts a failure listed against two principles once, by its first criterion", () => {
    const report = fixtureJson("axe");
    const axe = report.axe!;
    const first = axe.failed[0]!;
    const twoPrinciples: Report = {
      ...report,
      axe: {
        ...axe,
        failed: [{ ...first, about: { ...first.about, criteria: ["2.4.4", "4.1.2"] } }, ...axe.failed.slice(1)],
      },
    };
    const before = values(failuresByPrinciple(report));
    const after = values(failuresByPrinciple(twoPrinciples));
    // The first finding was 4.1.2 (Robust); now it is 2.4.4 then 4.1.2, so it moves to Operable only.
    expect(first.about.criteria).toEqual(["4.1.2"]);
    expect(after).toEqual({ ...before, "2": before["2"]! + 1, "4": before["4"]! - 1 });
    expect(barTotal(failuresByPrinciple(twoPrinciples))).toBe(failureCount(twoPrinciples));
  });

  it("adds a bar for failures with no WCAG criterion, only when there are some", () => {
    const report = fixtureJson("axe");
    expect(failuresByPrinciple(report).map((b) => b.key)).toEqual(["1", "2", "3", "4"]);
    const axe = report.axe!;
    const first = axe.failed[0]!;
    const noCriterion: Report = {
      ...report,
      // The schema asks for at least one criterion; this one isn't a WCAG number.
      axe: {
        ...axe,
        failed: [{ ...first, about: { ...first.about, criteria: ["best-practice"] } }, ...axe.failed.slice(1)],
      },
    };
    const bars = failuresByPrinciple(noCriterion);
    expect(bars.at(-1)).toEqual({ key: "none", label: "No WCAG criterion given", value: 1 });
    expect(barTotal(bars)).toBe(failureCount(noCriterion));
  });

  it.each(FIXTURE_NAMES)("adds up to the failures in %s", (name) => {
    const report = fixtureJson(name);
    expect(barTotal(failuresByPrinciple(report))).toBe(failureCount(report));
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

describe("coverageBars", () => {
  it("counts checked, partly checked and not checked, leaving obsolete out", () => {
    const coverage = fixtureJson("audit").coverage;
    // Counted from the fixture itself, independently of the code under test.
    const byStatus = (s: string) => coverage.criteria.filter((c) => c.status === s).length;
    const result = coverageBars(coverage);
    expect(result.bars).toEqual([
      { key: "checked", label: "Checked", value: byStatus("checked") },
      { key: "partly-checked", label: "Partly checked", value: byStatus("partly-checked") },
      { key: "not-checked", label: "Not checked: needs a person", value: byStatus("not-checked") },
    ]);
    expect(values(result.bars)).toEqual({ checked: 2, "partly-checked": 32, "not-checked": 52 });
    expect(result.obsolete).toBe(1);
    expect(result.levels).toEqual(["A", "AA", "AAA"]);
    expect(barTotal(result.bars) + result.obsolete).toBe(coverage.criteria.length);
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

describe("donutArcs", () => {
  const bars = (values: number[]) => values.map((value, i) => ({ key: `k${i}`, label: `L${i}`, value }));
  const lengthOf = (dashArray: string) => Number(dashArray.split(" ")[0]);

  it("draws each part as long as its share, from 12 o'clock, with a gap after each", () => {
    const arcs = donutArcs(bars([7, 2, 1]));
    expect(arcs.map((a) => a.key)).toEqual(["k0", "k1", "k2"]);
    expect(arcs.map((a) => lengthOf(a.dashArray))).toEqual([70 - DONUT_GAP, 20 - DONUT_GAP, 10 - DONUT_GAP]);
    // Each dash array goes once round the circle.
    for (const arc of arcs) {
      const [on, off] = arc.dashArray.split(" ").map(Number);
      expect(on! + off!).toBeCloseTo(DONUT_CIRCUMFERENCE, 6);
    }
    expect(arcs.map((a) => Number(a.dashOffset))).toEqual([25, 25 - 70, 25 - 90]);
  });

  it("leaves out parts at 0 but keeps each part's pattern number, and draws a lone part as the whole ring", () => {
    const arcs = donutArcs(bars([0, 0, 4]));
    expect(arcs).toEqual([{ key: "k2", index: 2, dashArray: `${DONUT_CIRCUMFERENCE} 0`, dashOffset: "25" }]);
    expect(donutArcs(bars([0, 0, 0]))).toEqual([]);
  });

  it("matches the measured counts of every fixture", () => {
    for (const name of FIXTURE_NAMES) {
      const measured = measuredBars(fixtureJson(name));
      const drawn = donutArcs(measured);
      expect(
        drawn.map((a) => a.key),
        name,
      ).toEqual(measured.filter((b) => b.value > 0).map((b) => b.key));
    }
  });
});

describe("chart labels", () => {
  it.each(FIXTURE_NAMES)("have no verdict words for %s", (name) => {
    const report = fixtureJson(name);
    const labels = [
      ...measuredBars(report),
      ...failuresByLevel(report),
      ...failuresByPrinciple(report),
      ...topFixes(report).bars,
      ...coverageBars(report.coverage).bars,
    ].map((b) => b.label);
    expect(bannedWordsIn(labels.join("\n"), true)).toEqual([]);
  });
});
