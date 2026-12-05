// WCAG contrast of two computed CSS colours ("rgb(r, g, b)"), or of two drawn pixels, for the
// browser tests that check the viewer's own colours, and for the unit test that checks the ratios
// written in tokens.css. Test code only: the viewer itself never computes a ratio (the engine
// measures them; HANDOFF §7). No test runner's imports, so both Playwright and Vitest can use it.

/** The relative luminance of a colour from its red, green and blue, each 0 to 255. */
export function channelLuminance(red: number, green: number, blue: number): number {
  const [r, g, b] = [red, green, blue].map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

/** The relative luminance of a computed CSS colour, "rgb(r, g, b)". */
export function luminance(css: string): number {
  const parts = css.match(/\d+(\.\d+)?/g);
  if (parts === null || parts.length < 3) throw new Error(`No colour in ${css}`);
  const [r, g, b] = parts.slice(0, 3).map(Number);
  return channelLuminance(r!, g!, b!);
}

/** The contrast ratio of two relative luminances. */
export function luminanceContrast(a: number, b: number): number {
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

export function contrast(a: string, b: string): number {
  return luminanceContrast(luminance(a), luminance(b));
}
