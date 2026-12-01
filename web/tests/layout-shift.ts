// Measuring layout shift (CLS) in the built site, for tests/e2e/layout-shift*.spec.ts: every
// layout-shift entry the browser records while a page loads, settles, and is scrolled to the
// bottom and back, on a desktop, a tablet and a phone, with and without a slow 4G connection.
import { expect, type Browser, type BrowserContextOptions, type Page } from "@playwright/test";

/** The windows the site is checked at. Phones and tablets are touch screens with dense pixels. */
export const DEVICES: Record<string, BrowserContextOptions> = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  tablet: { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
};

/**
 * The runs for a list of pages: every page on every device at full speed; on slow 4G, every page
 * on the phone (where every shift found so far showed up), and on the tablet and desktop only the
 * pages named in `slowEverywhere`. Slow runs take seconds each, one after another in CI, so the
 * slow tablet and desktop runs are kept to one page for each way a page can move.
 */
export function runs(
  pages: readonly string[],
  slowEverywhere: readonly string[],
): { path: string; device: string; slow: boolean }[] {
  return pages.flatMap((path) =>
    Object.keys(DEVICES).flatMap((device) => [
      { path, device, slow: false },
      ...(device === "mobile" || slowEverywhere.includes(path) ? [{ path, device, slow: true }] : []),
    ]),
  );
}

/**
 * Lighthouse's "slow 4G" as Chrome DevTools applies it: 562.5ms round trip, 1.47 Mbit/s down,
 * 675 kbit/s up, and the processor slowed four times, as a mid-range phone.
 */
const SLOW_4G = {
  offline: false,
  latency: 562.5,
  downloadThroughput: (1474.56 * 1024) / 8,
  uploadThroughput: (675 * 1024) / 8,
};
const SLOW_CPU = 4;

export interface Shift {
  value: number;
  sources: string[];
}

/** Records every layout shift, with what moved, from the first paint on. */
function recordShifts() {
  const shifts: { value: number; hadRecentInput: boolean; sources: string[] }[] = [];
  (window as unknown as { layoutShifts: typeof shifts }).layoutShifts = shifts;
  const describe = (node: Node | null): string => {
    if (!(node instanceof Element)) return node === null ? "(gone)" : node.nodeName;
    const id = node.id === "" ? "" : `#${node.id}`;
    const classes = Array.from(node.classList)
      .slice(0, 3)
      .map((c) => `.${c}`)
      .join("");
    return `${node.tagName.toLowerCase()}${id}${classes}`;
  };
  new PerformanceObserver((list) => {
    for (const entry of list.getEntries() as unknown as {
      value: number;
      hadRecentInput: boolean;
      sources: { node: Node | null; previousRect: DOMRectReadOnly; currentRect: DOMRectReadOnly }[];
    }[]) {
      shifts.push({
        value: entry.value,
        hadRecentInput: entry.hadRecentInput,
        sources: entry.sources.map(
          (s) =>
            `${describe(s.node)} at ${Math.round(s.previousRect.x)},${Math.round(s.previousRect.y)} ` +
            `${Math.round(s.previousRect.width)}x${Math.round(s.previousRect.height)} -> ` +
            `${Math.round(s.currentRect.x)},${Math.round(s.currentRect.y)} ` +
            `${Math.round(s.currentRect.width)}x${Math.round(s.currentRect.height)}`,
        ),
      });
    }
  }).observe({ type: "layout-shift", buffered: true });
}

/** Scrolls to the bottom a window at a time, then back to the top, letting each step settle. */
async function scrollThrough(page: Page) {
  for (let i = 0; i < 60; i++) {
    const atBottom = await page.evaluate(() => {
      window.scrollBy(0, Math.round(window.innerHeight * 0.8));
      return window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
    });
    await page.waitForTimeout(150);
    if (atBottom) break;
  }
  await page.waitForTimeout(600);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(600);
}

/**
 * Opens `path` in a fresh window of the given device (nothing cached), slow or not, lets it load
 * and settle, scrolls through it, and returns the shifts not caused by input (as CLS counts them).
 */
export async function shiftsOn(
  browser: Browser,
  baseURL: string,
  path: string,
  device: BrowserContextOptions,
  slow: boolean,
  ready?: (page: Page) => Promise<void>,
): Promise<Shift[]> {
  const context = await browser.newContext({ ...device, baseURL });
  try {
    const page = await context.newPage();
    if (slow) {
      const cdp = await context.newCDPSession(page);
      await cdp.send("Network.enable");
      await cdp.send("Network.emulateNetworkConditions", SLOW_4G);
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: SLOW_CPU });
    }
    await page.addInitScript(recordShifts);
    if (slow) {
      // Someone on a slow connection scrolls before the page's JavaScript has arrived: anything
      // that changes as it starts, even far down the page, is in view for them.
      await page.goto(path, { waitUntil: "domcontentloaded", timeout: 120_000 });
      await scrollThrough(page);
    } else {
      await page.goto(path, { waitUntil: "load", timeout: 120_000 });
    }
    await page.waitForLoadState("networkidle", { timeout: 120_000 });
    if (ready !== undefined) await ready(page);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(slow ? 2000 : 800);
    await scrollThrough(page);
    const all = await page.evaluate(
      () =>
        (window as unknown as { layoutShifts: { value: number; hadRecentInput: boolean; sources: string[] }[] })
          .layoutShifts,
    );
    expect(all, "the layout-shift observer ran").toBeDefined();
    return all.filter((s) => !s.hadRecentInput).map(({ value, sources }) => ({ value, sources }));
  } finally {
    await context.close();
  }
}
