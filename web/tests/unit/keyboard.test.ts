import { describe, expect, it } from "vitest";
import { framesSentence, markerPlace, stopLabel, stopViews, walkSentence } from "@/lib/keyboard";
import type { Interaction } from "@/lib/report";
import { bannedWordsIn } from "../wording";
import { fixtureJson } from "../fixtures";

const report = fixtureJson("interaction");
const interaction = report.interaction!;

function ended(how: Interaction["keyboard"]["ended"], framesEntered = 0): Interaction {
  return { ...interaction, keyboard: { ...interaction.keyboard, ended: how, framesEntered } };
}

describe("stopViews", () => {
  it("lists every stop in tab order, with the keyboard and voice findings about its element", () => {
    const stops = stopViews(report);
    expect(stops.map((s) => s.index)).toEqual(interaction.keyboard.tabOrder.map((_, i) => i + 1));
    const email = stops.find((s) => s.label === "“Your address”")!;
    expect(email.findings.map((f) => [f.rule, f.state])).toEqual([["field-label-in-name", "failed"]]);
    const edge = stops.find((s) => s.label === "“At the bar's edge”")!;
    expect(edge.findings.map((f) => f.rule)).toEqual(["focus-partly-obscured", "focus-appearance"]);
    // Every keyboard and voice finding on a stop is listed under it, and nothing else.
    const listed = stops.flatMap((s) => s.findings);
    expect(listed.every((f) => f.probe === "keyboard" || f.probe === "voice")).toBe(true);
  });

  it("has nothing to list for a report from before the keyboard walk", () => {
    expect(stopViews({ ...report, interaction: null })).toEqual([]);
  });
});

describe("stopLabel", () => {
  it("quotes the name, or says what it is when it has none", () => {
    expect(stopLabel({ name: " Search ", role: "button", frame: false })).toBe("“Search”");
    expect(stopLabel({ name: "", role: "link", frame: false })).toBe("a link with no name");
    expect(stopLabel({ name: "", role: "img", frame: false })).toBe("an img with no name");
    expect(stopLabel({ name: "", role: "generic", frame: false })).toBe("an element with no name");
    expect(stopLabel({ name: "", role: "", frame: true })).toBe("a frame with no name");
  });
});

describe("walkSentence", () => {
  it("says how the walk ended, in counts", () => {
    expect(walkSentence(interaction)).toBe(
      "WCAG Checker pressed Tab from the top of the page and reached 19 stops, then the end of the page.",
    );
    expect(walkSentence(ended("stop-limit"))).toContain("stopped after 19 stops, the most it checks on one page");
    expect(walkSentence(ended("time-limit"))).toContain("ran out of time");
    expect(walkSentence(ended("trapped"))).toContain("got stuck after 19 stops");
    expect(walkSentence(ended("no-stops"))).toContain("reached nothing");
    expect(walkSentence(null)).toContain("from before WCAG Checker walked pages with the keyboard");
  });

  it("says nothing of frames unless Tab went into one", () => {
    expect(framesSentence(interaction)).toBeNull();
    expect(framesSentence(ended("end-of-page", 1))).toBe(
      "Tab went into 1 frame; the stops inside it aren't listed or checked.",
    );
    expect(framesSentence(ended("end-of-page", 2))).toContain("2 frames; the stops inside them");
  });

  it("gives no verdict", () => {
    const all = (["end-of-page", "no-stops", "stop-limit", "time-limit", "trapped"] as const).map((how) =>
      walkSentence(ended(how, 1)),
    );
    expect(
      bannedWordsIn([...all, walkSentence(null), framesSentence(ended("end-of-page", 1))!].join("\n"), true),
    ).toEqual([]);
  });
});

describe("markerPlace", () => {
  const evidence = { file: "x.jpg", width: 1000, height: 2000, clipped: false };

  it("places a box in percentages of the screenshot", () => {
    expect(markerPlace({ x: 100, y: 500, width: 200, height: 40 }, evidence)).toEqual({
      left: 10,
      top: 25,
      width: 20,
      height: 2,
    });
  });

  it("cuts a box at the screenshot's edge, and has no place for one outside it or without a box", () => {
    expect(markerPlace({ x: 900, y: 1990, width: 200, height: 40 }, evidence)).toEqual({
      left: 90,
      top: 99.5,
      width: 10,
      height: 0.5,
    });
    expect(markerPlace({ x: 10, y: 2500, width: 20, height: 20 }, evidence)).toBeNull();
    expect(markerPlace(null, evidence)).toBeNull();
    expect(markerPlace({ x: 1, y: 1, width: 1, height: 1 }, null)).toBeNull();
  });
});
