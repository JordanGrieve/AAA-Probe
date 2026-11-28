import { describe, expect, it } from "vitest";
import { countsFor, groupView, groupViews, type ContrastGroupView, type RuleGroupView } from "@/lib/derive";
import { fixtureJson } from "../fixtures";

describe("countsFor", () => {
  it("adds contrast, axe-core, the keyboard and voice checks and the reflow check together, per state", () => {
    expect(countsFor(fixtureJson("audit"))).toEqual({
      failed: { total: 7, contrast: 7, axe: 0, interaction: 0, reflow: 0 },
      needsHuman: { total: 4, contrast: 2, axe: 0, interaction: 0, reflow: 0, structure: 2, alt: 0 },
      notTested: { total: 1, contrast: 1 },
      exempt: 1,
      axeRan: true,
      interactionRan: true,
      reflowRan: true,
      structureRan: true,
      altRan: true,
    });
    expect(countsFor(fixtureJson("axe"))).toEqual({
      failed: { total: 5, contrast: 1, axe: 4, interaction: 0, reflow: 0 },
      needsHuman: { total: 1, contrast: 0, axe: 1, interaction: 0, reflow: 0, structure: 0, alt: 0 },
      notTested: { total: 0, contrast: 0 },
      exempt: 0,
      axeRan: true,
      interactionRan: true,
      reflowRan: true,
      structureRan: true,
      altRan: true,
    });
    expect(countsFor(fixtureJson("interaction"))).toMatchObject({
      failed: { total: 9, contrast: 1, axe: 0, interaction: 7, reflow: 1 },
      needsHuman: { total: 7, contrast: 0, axe: 0, interaction: 5, reflow: 0, structure: 2 },
    });
    expect(countsFor(fixtureJson("reflow"))).toMatchObject({
      failed: { reflow: 2 },
      needsHuman: { reflow: 2 },
    });
    expect(countsFor({ ...fixtureJson("reveal"), reflow: null }).reflowRan).toBe(false);
    expect(countsFor(fixtureJson("structure")).needsHuman.structure).toBe(4);
    expect(countsFor({ ...fixtureJson("reveal"), structure: null }).structureRan).toBe(false);
    expect(countsFor(fixtureJson("alt")).needsHuman.alt).toBe(7);
    expect(countsFor({ ...fixtureJson("reveal"), images: null }).altRan).toBe(false);
  });

  it("says when axe-core, or the keyboard and voice checks, didn't run", () => {
    expect(countsFor({ ...fixtureJson("reveal"), axe: null }).axeRan).toBe(false);
    expect(countsFor({ ...fixtureJson("reveal"), interaction: null }).interactionRan).toBe(false);
  });
});

describe("groupViews", () => {
  it("keeps the engine's order", () => {
    const report = fixtureJson("fix-groups");
    expect(groupViews(report).map((g) => g.id)).toEqual(report.fixGroups.map((g) => g.id));
  });

  it("shows one shared colour with its swatches on every ground", () => {
    const report = fixtureJson("fix-groups");
    const view = groupViews(report).find((g) => g.id === "contrast-9397ab-aaa") as ContrastGroupView;
    expect(view.headline).toBe("Lighten blue-grey text #9397ab to #abb0c4 (AAA)");
    expect(view.count).toBe(8);
    // Each ground's sample shows the page's own text with the lowest ratio measured there.
    expect(view.now).toEqual([
      { ink: "#9397ab", ground: "#151825", title: "Now", ratio: "6.10:1", text: "Work" },
      { ink: "#9397ab", ground: "#161826", title: "Now", ratio: "6.08:1", text: "Last updated" },
      { ink: "#9397ab", ground: "#232532", title: "Now", ratio: "5.24:1", text: "01" },
    ]);
    expect(view.fixes).toEqual([
      {
        level: "AAA",
        colour: "#abb0c4",
        css: "color: #abb0c4;",
        swatches: [
          { ink: "#abb0c4", ground: "#151825", title: "AAA fix", ratio: null, text: "Work" },
          { ink: "#abb0c4", ground: "#161826", title: "AAA fix", ratio: null, text: "Last updated" },
          { ink: "#abb0c4", ground: "#232532", title: "AAA fix", ratio: null, text: "01" },
        ],
        verified: "Verified: applied to all 8 together and measured again in the page, the lowest contrast was 7.04:1.",
      },
    ]);
    expect(view.unavailable).toEqual([]);
    expect(view.members.map((m) => m.label)).toEqual(report.fixGroups[1]?.findings.map((i) => report.failed[i]?.text));
  });

  it("explains a group with no single colour once for both levels", () => {
    const view = groupViews(fixtureJson("fix-groups")).find((g) => g.id === "contrast-777777-aa") as ContrastGroupView;
    expect(view.headline).toBe("Grey text #777777: no single replacement colour");
    expect(view.fixes).toEqual([]);
    expect(view.unavailable).toEqual([
      {
        levels: "AA or AAA",
        reason: expect.stringContaining("some backgrounds are lighter than the text and some darker"),
      },
    ]);
  });

  it("shows a fix at one level and the reason there is none at the other", () => {
    const view = groupViews(fixtureJson("audit")).find((g) => g.id === "contrast-777777-aa") as ContrastGroupView;
    expect(view.headline).toBe("Darken grey text #777777 to #707070 (AA)");
    expect(view.unavailable).toEqual([
      { levels: "AAA", reason: expect.stringContaining("didn't reach the level on every item") },
    ]);
  });

  it("describes translucent ink in words", () => {
    const view = groupViews(fixtureJson("audit")).find((g) => g.id === "contrast-00000033-aa") as ContrastGroupView;
    expect(view.headline).toBe("Black text #000000 at opacity 0.20: no single replacement colour");
    expect(view.now[0]?.ink).toBe("#00000033");
  });

  it("offers both levels when an AA group has both colours", () => {
    const view = groupViews(fixtureJson("reveal"))[0] as ContrastGroupView;
    expect(view.headline).toBe("Darken grey text #777777 to #767676 (AA) or #595959 (AAA)");
    expect(view.fixes.map((f) => f.verified)).toEqual([
      "Verified: applied and measured again in the page, the contrast was 4.54:1.",
      "Verified: applied and measured again in the page, the contrast was 7.00:1.",
    ]);
  });

  it("shows axe-core's rule, description and link for axe groups", () => {
    const report = fixtureJson("axe");
    const view = groupViews(report)[0] as RuleGroupView;
    expect(view).toMatchObject({
      kind: "rule",
      probe: "axe",
      rule: "image-alt",
      level: "A",
      criteria: ["1.1.1"],
      count: 2,
      description: "Images must have alternative text",
      helpUrl: "https://dequeuniversity.com/rules/axe/4.14/image-alt?application=axeAPI",
      headline: "Images must have alternative text (axe-core rule image-alt)",
    });
    expect(view.members.map((m) => m.selector)).toEqual(["img", "iframe >>> frame >>> #framed"]);
    // Said from the group's own findings, not made up.
    expect(view.affected).toBe("2 images");
    expect(view.members.map((m) => m.element)).toEqual([
      "image with no text alternative",
      "image with no text alternative, inside a frame",
    ]);
  });

  it("says what a contrast group touches with the page's own texts", () => {
    const view = groupViews(fixtureJson("fix-groups")).find((g) => g.id === "contrast-9184d9-aaa") as ContrastGroupView;
    expect(view.affected).toBe("“Get in touch”, “See the work” and “Read more”");
    expect(view.members[0]?.element).toBe("paragraph “Get in touch”");
  });

  it("refuses a group that points at a finding the report doesn't have", () => {
    const report = fixtureJson("reveal");
    const broken = { ...report.fixGroups[0]!, findings: [5] };
    expect(() => groupView(report, broken)).toThrow("points at finding 5");
  });
});
