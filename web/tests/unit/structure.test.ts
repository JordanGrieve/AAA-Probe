import { describe, expect, it } from "vitest";
import type { Structure } from "@/lib/report";
import { landmarkTree, landmarkWords, structureSentence } from "@/lib/structure";
import { bannedWordsIn } from "../wording";
import { fixtureJson } from "../fixtures";

function structure(changes: Partial<Structure> = {}): Structure {
  const section = fixtureJson("structure").structure;
  if (section === null) throw new Error("the structure fixture has a structure section");
  return { ...section, ...changes };
}

describe("structureSentence", () => {
  it("counts the headings and landmarks", () => {
    expect(structureSentence(structure())).toBe("The page has 7 headings and 5 landmarks.");
  });

  it("says one of each in the singular", () => {
    const one = structure();
    expect(
      structureSentence({
        ...one,
        headings: one.headings.slice(0, 1),
        landmarks: one.landmarks.slice(0, 1),
      }),
    ).toBe("The page has 1 heading and 1 landmark.");
  });

  it("says when the page has neither", () => {
    expect(structureSentence(structure({ headings: [], landmarks: [] }))).toBe(
      "The page has no headings and no landmarks.",
    );
  });

  it("says when the check didn't run", () => {
    expect(structureSentence(null)).toBe(
      "The page structure check didn't run: this report is from before WCAG Checker had it.",
    );
  });
});

describe("landmarkWords", () => {
  it("names each role in plain words", () => {
    expect(landmarkWords("banner")).toBe("Banner: the site's header");
    expect(landmarkWords("contentinfo")).toBe("Content info: the site's footer");
    expect(landmarkWords("main")).toBe("Main content");
    expect(landmarkWords("complementary")).toBe("Complementary: content beside the main content");
  });

  it("has no verdict words", () => {
    for (const role of [
      "banner",
      "navigation",
      "main",
      "complementary",
      "contentinfo",
      "search",
      "form",
      "region",
    ] as const) {
      expect(bannedWordsIn(landmarkWords(role), true)).toEqual([]);
    }
  });
});

describe("landmarkTree", () => {
  it("nests a landmark in the one its selector goes on from", () => {
    const shape = (nodes: ReturnType<typeof landmarkTree>): unknown[] =>
      nodes.map(({ landmark, inside }) => (inside.length === 0 ? landmark.role : [landmark.role, ...shape(inside)]));
    expect(shape(landmarkTree(structure().landmarks))).toEqual([
      ["banner", "navigation"],
      ["main", "search"],
      "contentinfo",
    ]);
    expect(landmarkTree([])).toEqual([]);
  });

  it("keeps one whose selector only starts alike beside it, not inside", () => {
    const [first] = structure().landmarks;
    const at = (selector: string) => ({ ...first!, selector });
    const tree = landmarkTree([at("#main"), at("#main-nav"), at("#main > form")]);
    expect(tree.map((node) => node.landmark.selector)).toEqual(["#main", "#main-nav", "#main > form"]);
  });
});
