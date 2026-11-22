// WCAG contrast of two computed CSS colours ("rgb(r, g, b)"), for the browser tests that check
// the viewer's own colours. Test code only: the viewer itself never computes a ratio (the engine
// measures them; HANDOFF §7).
import { expect } from "@playwright/test";

/** The relative luminance of a computed CSS colour, "rgb(r, g, b)". */
export function luminance(css: string): number {
  const parts = css.match(/\d+(\.\d+)?/g);
  expect(parts, `a colour in ${css}`).not.toBeNull();
  const [r, g, b] = parts!.slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

export function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}
