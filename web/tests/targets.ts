// What the target-size specs measure (touch-targets.spec.ts, touch-targets-scan.spec.ts): every
// control, at least 44px each way on a desktop and 52px on a phone (--target in tokens.css).
import { expect, type Page } from "@playwright/test";

export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true };

/** The two sizes measured, each with the least a control may be each way. */
export const SIZES = [
  { device: "phone", ...PHONE, min: 52 },
  { device: "desktop", viewport: { width: 1280, height: 800 }, hasTouch: false, min: 44 },
] as const;

/**
 * Every visible control drawn as one (buttons, disclosures, fields, links with a class), and every
 * link standing on its own, with its size. A link stands on its own when no words outside it run
 * in its line: its block holds no other text reached through inline elements only (a tag beside
 * it is a box of its own, not words in a sentence).
 */
export function controls(page: Page) {
  return page.evaluate(() => {
    const shown = (el: Element) =>
      el.getClientRects().length > 0 &&
      !el.closest("[hidden], .visually-hidden") &&
      getComputedStyle(el).visibility === "visible";
    const blockOf = (el: Element): Element => {
      let node = el.parentElement;
      while (node !== null && getComputedStyle(node).display === "inline") node = node.parentElement;
      return node ?? document.body;
    };
    const inSentence = (link: Element) => {
      const block = blockOf(link);
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        if (link.contains(node) || !/[\p{L}\p{N}]/u.test(node.textContent ?? "")) continue;
        let inline = true;
        for (let parent = node.parentElement; parent !== null && parent !== block; parent = parent.parentElement) {
          if (getComputedStyle(parent).display !== "inline") inline = false;
        }
        if (inline) return true;
      }
      return false;
    };
    const drawn = [...document.querySelectorAll("button, summary, select, input:not([type=hidden]), a[class]")];
    const alone = [...document.querySelectorAll("a:not([class])")].filter((a) => !inSentence(a));
    return [...drawn, ...alone]
      .filter((el) => shown(el) && !el.matches(".skip-link:not(:focus)"))
      .map((el) => {
        const { width, height } = el.getBoundingClientRect();
        return { name: (el.textContent ?? "").trim().slice(0, 40) || el.outerHTML.slice(0, 60), width, height };
      });
  });
}

/** Expects at least one control on the page, and every one at least `min` CSS pixels each way. */
export async function expectControlsAtLeast(page: Page, min: number) {
  const found = await controls(page);
  expect(found.length).toBeGreaterThan(0);
  for (const c of found) {
    expect(c.height, c.name).toBeGreaterThanOrEqual(min - 0.5);
    expect(c.width, c.name).toBeGreaterThanOrEqual(min - 0.5);
  }
}
