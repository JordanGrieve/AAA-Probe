// Whether a page fits its window and its boxes, for zoom.spec.ts and zoom-scan.spec.ts: at 400%
// zoom, with very large text on a small phone, and with text spaced out, nothing may scroll
// sideways, run off the edge or be cut off in its box.
import { expect, test, type Page } from "@playwright/test";
import { open, openEverything } from "./pages";

/** What doesn't fit, each described so a failure says which. */
function misfits(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const found: string[] = [];
    const width = document.documentElement.clientWidth;
    const name = (el: Element) =>
      `<${el.tagName.toLowerCase()} class="${el.getAttribute("class") ?? ""}"> “${(el.textContent ?? "").trim().slice(0, 50)}”`;
    /** Scrolls sideways in a box of its own, as code and wide pictures may (WCAG 1.4.10 allows it). */
    const scrollsItself = (el: Element) => {
      for (let node: Element | null = el; node !== null && node !== document.body; node = node.parentElement) {
        if (/auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
      }
      return false;
    };
    const drawn = (el: Element) =>
      el.getClientRects().length > 0 &&
      getComputedStyle(el).visibility === "visible" &&
      // Pictures included, hidden from screen readers or not: what is drawn off the edge is off the edge.
      el.closest(".visually-hidden, .skip-link, [inert], canvas, svg, .crop, .screenshot-map, .band-shot") === null;

    if (document.documentElement.scrollWidth > width) {
      found.push(`the page is ${document.documentElement.scrollWidth}px wide in a ${width}px window`);
    }
    for (const el of document.querySelectorAll("body *")) {
      if (!drawn(el)) continue;
      const box = el.getBoundingClientRect();
      if ((box.right > width + 1 || box.left < -1) && !scrollsItself(el)) {
        found.push(`runs ${Math.round(Math.max(box.right - width, -box.left))}px past the window: ${name(el)}`);
      }
      const style = getComputedStyle(el);
      // Words that spill out of their own box, past the window: the box itself fits.
      if (
        style.overflowX === "visible" &&
        el.clientWidth > 0 &&
        el.scrollWidth > el.clientWidth + 1 &&
        box.left + el.scrollWidth > width + 1 &&
        !scrollsItself(el) &&
        // The innermost one, not everything it is in.
        ![...el.children].some((child) => child.scrollWidth > child.clientWidth + 1)
      ) {
        found.push(`spills past the window: ${name(el)}`);
      }
      // Words wider or taller than a box that cuts them off.
      const ownText = [...el.childNodes].some((node) => node.nodeType === 3 && (node.textContent ?? "").trim() !== "");
      if (!ownText) continue;
      const cuts = (overflow: string) => overflow === "hidden" || overflow === "clip";
      if (cuts(style.overflowX) && el.scrollWidth > el.clientWidth + 1 && style.textOverflow !== "ellipsis") {
        found.push(`cut off at the side: ${name(el)}`);
      }
      if (cuts(style.overflowY) && el.scrollHeight > el.clientHeight + 1) {
        found.push(`cut off at the bottom: ${name(el)}`);
      }
    }
    return found;
  });
}

/** Pairs of words drawn over each other: text that collides as it grows. */
function collisions(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const words: { text: string; element: Element; box: DOMRect }[] = [];
    const walker = document.createTreeWalker(document.querySelector("main")!, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const element = node.parentElement!;
      const text = (node.textContent ?? "").trim();
      if (
        text === "" ||
        element.closest(".visually-hidden, [aria-hidden='true'], .screenshot-map, .crop, [inert]") !== null ||
        getComputedStyle(element).visibility !== "visible" ||
        // A list that opens over the page, on purpose.
        element.closest(".report-tabs") !== null
      ) {
        continue;
      }
      const range = document.createRange();
      range.selectNodeContents(node);
      for (const box of range.getClientRects()) {
        if (box.width > 2 && box.height > 2) words.push({ text: text.slice(0, 30), element, box });
      }
    }
    const found: string[] = [];
    for (let i = 0; i < words.length; i++) {
      for (let j = i + 1; j < Math.min(words.length, i + 60); j++) {
        const [a, b] = [words[i]!, words[j]!];
        if (a.element === b.element || a.element.contains(b.element) || b.element.contains(a.element)) continue;
        // An open pop-over (the overview's "What each count is made of") lies over the page on
        // purpose: its words are checked against each other, not against what is under it.
        if (a.element.closest("[popover]") !== b.element.closest("[popover]")) continue;
        const across = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
        const down = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
        // Lines set tightly share a few pixels of leading; half a line is words on words.
        if (across > 4 && down > Math.min(a.box.height, b.box.height) / 2) found.push(`“${a.text}” over “${b.text}”`);
      }
    }
    return found;
  });
}

/** Expects nothing on the page to run past the window, be cut off or be drawn over something else. */
async function expectFits(page: Page) {
  expect.soft(await misfits(page)).toEqual([]);
  expect.soft(await collisions(page)).toEqual([]);
  // And it can't be pushed sideways.
  await page.evaluate(() => window.scrollTo(9999, 0));
  expect(await page.evaluate(() => window.scrollX)).toBe(0);
}

/** The browser's own text size, as a person sets it: 16 is the usual, and rem and media queries follow it. */
async function setTextSize(page: Page, px: number) {
  const client = await page.context().newCDPSession(page);
  await client.send("Page.setFontSizes", { fontSizes: { standard: px, fixed: Math.round(px * 0.8125) } });
}

/** WCAG 1.4.12's spacing, all four at once. */
const SPACED = `
  * { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; }
  p { margin-bottom: 2em !important; }
`;

/** Every check, on every page given. */
export function testFit(pages: readonly string[]) {
  test.describe("400% zoom of a 1280 by 1024 window (1.4.10)", () => {
    // What a browser gives the page at that zoom: a 320 by 256 window, four times the pixels.
    test.use({ viewport: { width: 320, height: 256 }, deviceScaleFactor: 4 });
    for (const path of pages) {
      test(`${path} fits, with everything on it open`, async ({ page }) => {
        await open(page, path);
        await openEverything(page);
        await expectFits(page);
      });
    }
  });

  test.describe("200% zoom of a 1280px window (1.4.4)", () => {
    test.use({ viewport: { width: 640, height: 512 }, deviceScaleFactor: 2 });
    for (const path of pages) {
      test(`${path} fits, with everything on it open`, async ({ page }) => {
        await open(page, path);
        await openEverything(page);
        await expectFits(page);
      });
    }
  });

  for (const [device, width, height, size] of [
    ["a small phone", 320, 568, 32],
    ["a phone", 390, 844, 40],
  ] as const) {
    test.describe(`text at ${Math.round((size / 16) * 100)}% on ${device} (1.4.4)`, () => {
      test.use({ viewport: { width, height }, isMobile: true, hasTouch: true });
      for (const path of pages) {
        test(`${path} fits, with everything on it open`, async ({ page }) => {
          await setTextSize(page, size);
          await open(page, path);
          expect(await page.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize))).toBe(size);
          await openEverything(page);
          await expectFits(page);
        });
      }
    });
  }

  for (const width of [320, 1280]) {
    test.describe(`text spaced out, ${width}px wide (1.4.12)`, () => {
      test.use({ viewport: { width, height: 800 } });
      for (const path of pages) {
        test(`${path} fits, with everything on it open`, async ({ page }) => {
          await open(page, path);
          await openEverything(page);
          await page.addStyleTag({ content: SPACED });
          await expectFits(page);
        });
      }
    });
  }

  test.describe("a wide window (1.4.8)", () => {
    test.use({ viewport: { width: 1920, height: 1080 } });
    for (const path of pages) {
      test(`${path} keeps its lines to 80 characters`, async ({ page }) => {
        await open(page, path);
        await openEverything(page);
        const { lines, checked } = await page.evaluate(longLines);
        expect(checked).toBeGreaterThan(0);
        expect(lines).toEqual([]);
      });
    }
  });
}

/** Lines of reading longer than 80 characters (paragraphs, definitions, captions, list items of prose). */
function longLines() {
  const lines: string[] = [];
  let checked = 0;
  for (const block of document.querySelectorAll("main :is(p, dd, figcaption, caption, li)")) {
    // Words of its own, not a list item that only holds other blocks; and prose, not code.
    const own = [...block.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent ?? "");
    if (own.join("").trim().length < 40 || block.getClientRects().length === 0) continue;
    if (block.closest(".visually-hidden, [aria-hidden='true'], pre, code") !== null) continue;
    checked += 1;
    // Each line's characters, counted where they are drawn.
    const perLine = new Map<number, number>();
    const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      if (node.parentElement!.closest(".visually-hidden") !== null) continue;
      const text = node.textContent ?? "";
      for (let i = 0; i < text.length; i++) {
        const range = document.createRange();
        range.setStart(node, i);
        range.setEnd(node, i + 1);
        const box = range.getClientRects()[0];
        if (box === undefined || box.width === 0) continue;
        const middle = Math.round((box.top + box.bottom) / 16);
        perLine.set(middle, (perLine.get(middle) ?? 0) + 1);
      }
    }
    const longest = Math.max(0, ...perLine.values());
    if (longest > 80) lines.push(`${longest} characters: “${(block.textContent ?? "").trim().slice(0, 60)}”`);
  }
  return { lines, checked };
}
