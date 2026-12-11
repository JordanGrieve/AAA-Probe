// The landing page's "Where does this stop being easy to read?" (components/ContrastDemo.tsx):
// a text colour on the indigo band, from the band's own colour to white, and the contrast it
// has there by WCAG's formula. The scanner does the real thing, in the page; this is the same
// sum in the browser, so dragging the slider shows what a ratio looks like. Tested in
// tests/unit/contrast-demo.test.ts.
import { parseHexColour } from "./colour";

/** The band's colour (--color-deep in tokens.css; the test keeps the two the same). */
export const DEMO_GROUND = "#1d1960";

/** The slider's steps: 0 is the band's colour, the last is white. */
export const DEMO_STEPS = 200;

/** Where the slider starts: too faint for AA, but there if you look. */
export const DEMO_START = 68;

/** The text colour at a step, as "#rrggbb". */
export function demoInk(step: number): string {
  const ground = parseHexColour(DEMO_GROUND)!;
  const mix = (from: number) =>
    Math.round(from + ((255 - from) * step) / DEMO_STEPS)
      .toString(16)
      .padStart(2, "0");
  return `#${mix(ground.r)}${mix(ground.g)}${mix(ground.b)}`;
}

/** The contrast ratio of the text at a step, on the band (WCAG's relative luminance). */
export function demoRatio(step: number): number {
  return (luminance(demoInk(step)) + 0.05) / (luminance(DEMO_GROUND) + 0.05);
}

/** The first step whose text reaches `ratio`: the smallest change that does. */
export function demoStepFor(ratio: number): number {
  for (let step = 0; step < DEMO_STEPS; step++) {
    if (demoRatio(step) >= ratio) return step;
  }
  return DEMO_STEPS;
}

function luminance(hex: string): number {
  const { r, g, b } = parseHexColour(hex)!;
  const linear = (channel: number) => {
    const c = channel / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
}
