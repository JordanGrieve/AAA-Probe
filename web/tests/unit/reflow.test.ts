import { describe, expect, it } from "vitest";
import { edgePlace, reflowSentence } from "@/lib/reflow";
import type { Reflow } from "@/lib/report";
import { bannedWordsIn } from "../wording";
import { fixtureJson } from "../fixtures";

function reflow(changes: Partial<Reflow> = {}): Reflow {
  const section = fixtureJson("reflow").reflow;
  if (section === null) throw new Error("the reflow fixture has a reflow section");
  return { ...section, ...changes };
}

describe("reflowSentence", () => {
  it("says how wide the page was, and that it scrolls sideways", () => {
    expect(reflowSentence(reflow({ pageWidth: 616, cutOff: false, limited: false }))).toBe(
      "At 320 pixels wide, the width of a 1280 pixel window zoomed in four times, the page was 616 pixels wide, so it scrolls sideways.",
    );
  });

  it("says when the page cuts off what passes the edge instead", () => {
    expect(reflowSentence(reflow({ pageWidth: 616, cutOff: true, limited: false }))).toBe(
      "At 320 pixels wide, the width of a 1280 pixel window zoomed in four times, the page cuts off what reaches past the window's right edge.",
    );
  });

  it("says when nothing passed the edge", () => {
    expect(reflowSentence(reflow({ pageWidth: 320, cutOff: false, failed: [], needsHuman: [] }))).toBe(
      "At 320 pixels wide, the width of a 1280 pixel window zoomed in four times, nothing reached past the window's right edge.",
    );
  });

  it("says when the list stopped at its limit", () => {
    expect(reflowSentence(reflow({ pageWidth: 2000, cutOff: false, limited: true }))).toMatch(
      / Only the first 20 elements are listed\.$/,
    );
  });

  it("says when the check didn't run", () => {
    expect(reflowSentence(null)).toBe("The reflow check didn't run: this report is from before WCAG Checker had it.");
  });

  it("has no verdict words", () => {
    for (const section of [reflow(), reflow({ cutOff: true }), reflow({ pageWidth: 320 }), null]) {
      expect(bannedWordsIn(reflowSentence(section), true)).toEqual([]);
    }
  });
});

describe("edgePlace", () => {
  it("is where the window's edge falls on the screenshot, as a share of its width", () => {
    const section = reflow();
    const evidence = section.evidence;
    if (evidence === null) throw new Error("the reflow fixture has a screenshot");
    expect(edgePlace(section)).toBeCloseTo((320 / evidence.width) * 100);
  });

  it("is null when the page fit, so there is no edge to mark", () => {
    expect(edgePlace(reflow({ pageWidth: 320 }))).toBeNull();
  });
});
