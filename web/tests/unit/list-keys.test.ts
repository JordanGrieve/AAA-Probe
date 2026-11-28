// Keys for a list of texts that come from the data (lib/list-keys.ts), for React lists of
// messages: the same text twice gets two different keys, and a key never depends on where in
// the list an item is, only on the text and how many times it came before.
import { describe, expect, it } from "vitest";
import { isOneOf } from "@/lib/one-of";
import { keyedTexts } from "@/lib/list-keys";

describe("keyedTexts", () => {
  it("keys each text by itself", () => {
    expect(keyedTexts(["Fix the label.", "Add alt text."])).toEqual([
      { key: "Fix the label.", text: "Fix the label." },
      { key: "Add alt text.", text: "Add alt text." },
    ]);
  });

  it("tells repeats apart by how many came before, so the keys are unique", () => {
    const keys = keyedTexts(["Same.", "Other.", "Same.", "Same."]).map((m) => m.key);
    expect(new Set(keys).size).toBe(4);
    expect(keys).toEqual(["Same.", "Other.", "Same. (2)", "Same. (3)"]);
  });

  it("gives an item the same key wherever it sits, unless a repeat of it moves ahead", () => {
    const before = keyedTexts(["A.", "B."]);
    const after = keyedTexts(["New.", "A.", "B."]);
    expect(after.slice(1)).toEqual(before);
  });
});

describe("isOneOf", () => {
  const LIMITS = ["address", "site", "daily"] as const;

  it("narrows a value to one of a list's own", () => {
    const value: unknown = "site";
    expect(isOneOf(value, LIMITS)).toBe(true);
  });

  it("refuses anything else, whatever its type", () => {
    for (const value of ["busy", "", null, undefined, 3, {}]) {
      expect(isOneOf(value, LIMITS), String(value)).toBe(false);
    }
  });
});
