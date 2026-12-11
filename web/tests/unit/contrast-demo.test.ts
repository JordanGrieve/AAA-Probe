// The landing page's contrast slider (lib/contrast-demo.ts).
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { DEMO_GROUND, DEMO_START, DEMO_STEPS, demoInk, demoRatio, demoStepFor } from "@/lib/contrast-demo";
import { demoVerdict } from "@/lib/words";
import { parseHexColour } from "@/lib/colour";
import { channelLuminance, luminanceContrast } from "../contrast";

describe("the contrast slider", () => {
  it("runs from the band's own colour to white, on the band's colour in tokens.css", () => {
    const tokens = readFileSync(resolve(__dirname, "../../src/app/tokens.css"), "utf8");
    expect(/--color-deep: (#[0-9a-f]{6});/.exec(tokens)?.[1]).toBe(DEMO_GROUND);
    expect(demoInk(0)).toBe(DEMO_GROUND);
    expect(demoInk(DEMO_STEPS)).toBe("#ffffff");
    expect(demoRatio(0)).toBe(1);
  });

  it("works out the ratio as the tests' own formula does, rising all the way", () => {
    let last = 0;
    for (let step = 0; step <= DEMO_STEPS; step++) {
      const [ink, ground] = [demoInk(step), DEMO_GROUND].map((hex) => {
        const { r, g, b } = parseHexColour(hex)!;
        return channelLuminance(r, g, b);
      });
      expect(demoRatio(step)).toBeCloseTo(luminanceContrast(ink!, ground!), 6);
      expect(demoRatio(step)).toBeGreaterThanOrEqual(last);
      last = demoRatio(step);
    }
  });

  it.each([4.5, 7])("finds the smallest change that reaches %s:1", (ratio) => {
    const step = demoStepFor(ratio);
    expect(demoRatio(step)).toBeGreaterThanOrEqual(ratio);
    expect(demoRatio(step - 1)).toBeLessThan(ratio);
  });

  it("starts below AA, and gives white for a ratio nothing reaches", () => {
    expect(demoRatio(DEMO_START)).toBeLessThan(4.5);
    expect(demoStepFor(21)).toBe(DEMO_STEPS);
  });
});

describe("demoVerdict", () => {
  it.each([
    [1, "Too faint for AA. People with low vision lose this first."],
    [4.49, "Too faint for AA. People with low vision lose this first."],
    [4.5, "Reaches AA, but not AAA."],
    [6.99, "Reaches AA, but not AAA."],
    [7, "Reaches the AAA contrast level."],
    [21, "Reaches the AAA contrast level."],
  ])("at %s:1 says what it reaches", (ratio, words) => {
    expect(demoVerdict(ratio)).toBe(words);
  });
});
