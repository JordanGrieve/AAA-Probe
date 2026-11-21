import { describe, expect, it } from "vitest";
import { findingAnchor, findingKey, fingerprint } from "@/lib/finding-key";
import { FIXTURE_NAMES, fixtureJson } from "../fixtures";

/** The first item, or a failure naming what was missing: fixtures that lose findings must fail here. */
function first<T>(items: readonly T[] | undefined, what: string): T {
  const item = items?.[0];
  if (item === undefined) {
    throw new Error(`The fixture has no ${what}`);
  }
  return item;
}

describe("findingKey", () => {
  it("is the rule and the selector", () => {
    const grey = first(fixtureJson("audit").failed, "contrast failure");
    expect(findingKey(grey)).toBe("text-contrast|" + grey.selector);
  });

  it("names axe findings by their rule", () => {
    const rule = first(fixtureJson("axe").axe?.failed, "axe failure");
    expect(findingKey(rule)).toBe(rule.rule + "|" + rule.selector);
  });

  it("is unique within every fixture report", () => {
    for (const name of FIXTURE_NAMES) {
      const report = fixtureJson(name);
      const all = [
        ...report.failed,
        ...report.needsHuman,
        ...report.exempt,
        ...(report.axe?.failed ?? []),
        ...(report.axe?.needsHuman ?? []),
      ];
      const keys = all.map(findingKey);
      expect(new Set(keys).size, name).toBe(keys.length);
    }
  });
});

describe("fingerprint", () => {
  it("changes when the measured colours change", () => {
    const grey = first(fixtureJson("audit").failed, "contrast failure");
    expect(fingerprint({ ...grey, ink: "#000000" })).not.toBe(fingerprint(grey));
  });

  it("is the markup for axe findings", () => {
    const rule = first(fixtureJson("axe").axe?.failed, "axe failure");
    expect(fingerprint(rule)).toBe(rule.html);
  });
});

describe("findingAnchor", () => {
  it("survives selectors with spaces and >", () => {
    const grey = first(fixtureJson("audit").failed, "contrast failure");
    const anchor = findingAnchor(grey);
    expect(grey.selector).toContain(" > ");
    expect(anchor.startsWith("finding-")).toBe(true);
    expect(decodeURIComponent(anchor.slice("finding-".length))).toBe(findingKey(grey));
    expect(anchor).not.toContain(" ");
    expect(anchor).not.toContain(">");
  });
});
