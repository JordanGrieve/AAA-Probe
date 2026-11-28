import { describe, expect, it } from "vitest";
import { findingAnchor } from "@/lib/finding-key";
import {
  NO_FILTERS,
  PROBES,
  REASON_ORDER,
  entriesFor,
  findByAnchor,
  findingLevel,
  matches,
  notTestedByReason,
  notTestedMatches,
  ruleOptions,
  tabCounts,
  withinLevel,
  type Entry,
} from "@/lib/findings";
import type { NotTested } from "@/lib/report";
import { NOT_TESTED_REASONS } from "@/lib/words";
import { fixtureJson } from "../fixtures";

function only<T>(items: T[], what: string): T {
  expect(items, what).toHaveLength(1);
  return items[0] as T;
}

describe("entriesFor", () => {
  it("lists the alt text alerts as needing a human, found by the alt probe", () => {
    const report = fixtureJson("alt");
    const alt = entriesFor(report).filter((e) => e.probe === "alt");
    expect(alt).toHaveLength(report.images?.needsHuman.length ?? -1);
    expect(alt.every((e) => e.state === "needs-human")).toBe(true);
    expect(new Set(alt.map((e) => e.rule))).toEqual(
      new Set(["alt-suspicious", "alt-long", "alt-redundant", "alt-decorative-large"]),
    );
    expect(PROBES).toContain("alt");
  });

  it("lists the reflow check's findings, found by the reflow probe", () => {
    const report = fixtureJson("reflow");
    const reflow = entriesFor(report).filter((e) => e.probe === "reflow");
    const reflowSection = report.reflow;
    if (reflowSection === null) throw new Error("the reflow fixture has a reflow section");
    expect(reflow.filter((e) => e.state === "failed")).toHaveLength(reflowSection.failed.length);
    expect(reflow.filter((e) => e.state === "needs-human")).toHaveLength(reflowSection.needsHuman.length);
    expect(reflow.length).toBeGreaterThan(0);
    expect(PROBES).toContain("reflow");
  });

  it("lists failed, then needs a human, then exempt, contrast before axe-core", () => {
    const report = fixtureJson("axe");
    const states = entriesFor(report).map((e) => `${e.state}:${e.probe}`);
    expect(states).toEqual([
      "failed:contrast",
      "failed:axe",
      "failed:axe",
      "failed:axe",
      "failed:axe",
      "needs-human:axe",
    ]);
  });

  it("keeps every finding of the audit fixture, keyed with findingKey and findingAnchor", () => {
    const report = fixtureJson("audit");
    const entries = entriesFor(report);
    expect(entries).toHaveLength(
      report.failed.length +
        report.needsHuman.length +
        report.exempt.length +
        (report.structure?.needsHuman.length ?? 0),
    );
    const first = entries[0];
    expect(first?.key).toBe(`text-contrast|${report.failed[0]?.selector}`);
    expect(first?.anchor).toBe(findingAnchor(report.failed[0]!));
  });

  it("takes owners and rule from about", () => {
    const report = fixtureJson("axe");
    const button = only(
      entriesFor(report).filter((e) => e.rule === "button-name"),
      "button-name entries",
    );
    expect(button.owners).toEqual(["development", "content"]);
    expect(button.probe).toBe("axe");
  });
});

describe("findingLevel", () => {
  it("is AA for contrast that misses 1.4.3, AAA when only 1.4.6 is missed", () => {
    const report = fixtureJson("audit");
    const grey = report.failed[0]!;
    expect(grey.criteria).toContain("1.4.3");
    expect(findingLevel({ kind: "contrast", state: "failed", finding: grey })).toBe("AA");
    expect(findingLevel({ kind: "contrast", state: "failed", finding: { ...grey, criteria: ["1.4.6"] } })).toBe("AAA");
  });

  it("is AA for a contrast review whose worst pixel is below the AA ratio, otherwise AAA", () => {
    const review = fixtureJson("audit").needsHuman[0]!;
    expect(
      findingLevel({ kind: "contrast-review", state: "needs-human", finding: { ...review, worstRatio: 4.4 } }),
    ).toBe("AA");
    expect(findingLevel({ kind: "contrast-review", state: "needs-human", finding: { ...review, worstRatio: 5 } })).toBe(
      "AAA",
    );
  });

  it("is the rule's own level for axe-core", () => {
    const report = fixtureJson("axe");
    expect(findingLevel({ kind: "rule", state: "needs-human", finding: report.axe!.needsHuman[0]! })).toBe("AAA");
  });
});

describe("filters", () => {
  const entries = entriesFor(fixtureJson("axe"));
  const shown = (filter: Partial<typeof NO_FILTERS>): string[] =>
    entries.filter((e: Entry) => matches(e, { ...NO_FILTERS, ...filter })).map((e) => e.rule);

  it("shows everything with no filter", () => {
    expect(shown({})).toHaveLength(entries.length);
  });

  it("filters by owner", () => {
    expect(shown({ owner: "design" })).toEqual(["text-contrast"]);
    expect(shown({ owner: "content" })).toEqual([
      "button-name",
      "image-alt",
      "image-alt",
      "label",
      "identical-links-same-purpose",
    ]);
    expect(shown({ owner: "development" })).toEqual(["button-name", "image-alt", "image-alt", "label"]);
  });

  it("filters by level, up to the level chosen", () => {
    expect(withinLevel("AAA", "AA")).toBe(false);
    expect(withinLevel("AA", "AA")).toBe(true);
    expect(withinLevel("AA", "A")).toBe(false);
    expect(withinLevel("AAA", null)).toBe(true);
    expect(shown({ level: "A" })).toEqual(["button-name", "image-alt", "image-alt", "label"]);
    expect(shown({ level: "AA" })).toEqual(["text-contrast", "button-name", "image-alt", "image-alt", "label"]);
  });

  it("filters by rule and by probe", () => {
    expect(shown({ rule: "image-alt" })).toEqual(["image-alt", "image-alt"]);
    expect(shown({ probe: "contrast" })).toEqual(["text-contrast"]);
    expect(shown({ probe: "axe", owner: "content", level: "A" })).toEqual([
      "button-name",
      "image-alt",
      "image-alt",
      "label",
    ]);
  });

  it("applies only the rule and probe filters to not-tested items", () => {
    const item = fixtureJson("audit").notTested[0]!;
    expect(notTestedMatches(item, { ...NO_FILTERS, owner: "development", level: "A" })).toBe(true);
    expect(notTestedMatches(item, { ...NO_FILTERS, rule: "text-contrast" })).toBe(true);
    expect(notTestedMatches(item, { ...NO_FILTERS, rule: "image-alt" })).toBe(false);
    expect(notTestedMatches(item, { ...NO_FILTERS, probe: "axe" })).toBe(false);
  });
});

describe("tabCounts", () => {
  it("counts shown and total per tab", () => {
    const report = fixtureJson("audit");
    expect(tabCounts(report, NO_FILTERS)).toEqual({
      failed: { shown: 7, total: 7 },
      "needs-human": { shown: 4, total: 4 },
      "not-tested": { shown: 1, total: 1 },
      exempt: { shown: 1, total: 1 },
    });
    expect(tabCounts(fixtureJson("axe"), { ...NO_FILTERS, owner: "content" })).toEqual({
      failed: { shown: 4, total: 5 },
      "needs-human": { shown: 1, total: 1 },
      "not-tested": { shown: 0, total: 0 },
      exempt: { shown: 0, total: 0 },
    });
  });
});

describe("ruleOptions", () => {
  it("lists each rule once, with its count, in name order", () => {
    expect(ruleOptions(fixtureJson("axe"))).toEqual([
      { rule: "button-name", count: 1 },
      { rule: "identical-links-same-purpose", count: 1 },
      { rule: "image-alt", count: 2 },
      { rule: "label", count: 1 },
      { rule: "text-contrast", count: 1 },
    ]);
  });

  it("counts not-tested text under the contrast rule", () => {
    const report = fixtureJson("audit");
    expect(ruleOptions(report)).toContainEqual({ rule: "text-contrast", count: 11 });
  });
});

describe("findByAnchor", () => {
  it("finds every finding from its own anchor", () => {
    for (const name of ["audit", "axe", "fix-groups", "reveal"] as const) {
      const report = fixtureJson(name);
      for (const e of entriesFor(report)) {
        expect(findByAnchor(report, e.anchor)?.key, `${name} ${e.key}`).toBe(e.key);
      }
    }
  });

  it("finds a finding from a fragment the browser encoded differently", () => {
    const report = fixtureJson("audit");
    const target = entriesFor(report)[2]!;
    // Browsers may leave ( ) and | as they are, or encode them: both name the same finding.
    const decodedish = `finding-${target.key.replaceAll(" ", "%20").replaceAll(">", "%3E")}`;
    expect(findByAnchor(report, decodedish)?.key).toBe(target.key);
  });

  it("is null for other fragments and broken encodings", () => {
    const report = fixtureJson("audit");
    expect(findByAnchor(report, "findings")).toBeNull();
    expect(findByAnchor(report, "finding-text-contrast%7Cnowhere")).toBeNull();
    expect(findByAnchor(report, "finding-%E0%A4%A")).toBeNull();
  });
});

describe("notTestedByReason", () => {
  it("has a place in the order, and words, for every reason", () => {
    expect([...REASON_ORDER].sort()).toEqual(Object.keys(NOT_TESTED_REASONS).sort());
  });

  it("groups items by reason in a fixed order, leaving out empty reasons", () => {
    const base = fixtureJson("audit").notTested[0]!;
    const items: NotTested[] = [
      { ...base, selector: "#a", reason: "hidden" },
      { ...base, selector: "#b", reason: "visually-hidden" },
      { ...base, selector: "#c", reason: "hidden" },
    ];
    expect(notTestedByReason(items).map((g) => [g.reason, g.items.map((i) => i.selector)])).toEqual([
      ["visually-hidden", ["#b"]],
      ["hidden", ["#a", "#c"]],
    ]);
  });
});
