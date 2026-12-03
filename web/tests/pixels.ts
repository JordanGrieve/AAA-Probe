// What a part of the page looks like as drawn, read from a screenshot, for the pictures that have
// no role or name to test (a bar's fill, a key's chip, an icon). Forced colours (Windows high
// contrast) repaint them in the theme's few colours, and can wipe one out while its computed
// style still looks right, so the tests look at the pixels.
import { expect, type Locator, type Page } from "@playwright/test";
import { channelLuminance, luminance, luminanceContrast } from "./contrast";

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Marks must be at least 3:1 against what is next to them (1.4.11). */
const MARK_CONTRAST = 3;

/**
 * The share (0 to 1) of the pixels in `box` (CSS pixels, in the window) drawn at least 3:1
 * against `ground` (a computed colour, "rgb(r, g, b)"): 0 is nothing drawn, 1 all of it.
 */
export async function inkIn(page: Page, box: Box, ground: string): Promise<number> {
  const png = await page.screenshot({ clip: box, animations: "disabled" });
  // The screenshot is decoded by the browser itself: no image library in the tests.
  const rgba = await page.evaluate(async (base64) => {
    const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (context === null) throw new Error("no 2D canvas to decode the screenshot");
    context.drawImage(bitmap, 0, 0);
    return Array.from(context.getImageData(0, 0, bitmap.width, bitmap.height).data);
  }, png.toString("base64"));
  const behind = luminance(ground);
  let ink = 0;
  for (let i = 0; i < rgba.length; i += 4) {
    const drawn = channelLuminance(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!);
    if (luminanceContrast(drawn, behind) >= MARK_CONTRAST) ink += 1;
  }
  return ink / (rgba.length / 4);
}

/**
 * The same for a part of the page, in the middle of the window (clear of the sticky header),
 * looking `inset` CSS pixels in from each side (past its edge, say); a negative inset looks
 * outside it.
 */
export async function inkOf(part: Locator, ground: string, inset = 0): Promise<number> {
  await part.evaluate((element) => element.scrollIntoView({ block: "center" }));
  const box = await part.boundingBox();
  expect(box, "the part is drawn").not.toBeNull();
  return inkIn(
    part.page(),
    { x: box!.x + inset, y: box!.y + inset, width: box!.width - 2 * inset, height: box!.height - 2 * inset },
    ground,
  );
}

/** The page's ground: the colour of the window behind everything (in forced colours, Canvas). */
export function groundOf(page: Page): Promise<string> {
  return page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
}
