// What every page must be, whatever is on it, for every-page.spec.ts and every-page-scan.spec.ts:
// usable from end to end with the keyboard, and sound HTML underneath. Each page goes through the
// same checks, so a new page is held to them by being listed (pages.ts).
import { expect, test, type Page } from "@playwright/test";
import { contrast } from "./contrast";
import { textColours } from "./ground";
import { open, openEverything } from "./pages";

interface Stop {
  name: string;
  /** Its place in the page's own order of things Tab can reach. */
  index: number;
  ring: string;
  /** What covers a corner or the middle of it, or "". */
  covered: string;
  inWindow: boolean;
}

/** Marks everything Tab should reach, in the page's order, and says how many there are. */
function markTabbable(page: Page): Promise<number> {
  return page.evaluate(() => {
    const all = [
      ...document.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, summary, [tabindex]"),
    ]
      .filter((el) => el.tabIndex >= 0 && !el.matches(":disabled") && el.closest("[inert]") === null)
      .filter((el) => el.checkVisibility({ visibilityProperty: true }));
    all.forEach((el, index) => el.setAttribute("data-tab-order", String(index)));
    return all.length;
  });
}

/** What has focus now, and whether it can be seen. */
function focused(page: Page): Promise<Stop | null> {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (el === null || el === document.body || el === document.documentElement) return null;
    const style = getComputedStyle(el);
    const box = el.getBoundingClientRect();
    // Just inside each corner, and the middle: at all five, the topmost thing must be it.
    const inset = 4;
    const points = [
      [box.left + box.width / 2, box.top + box.height / 2],
      [box.left + inset, box.top + inset],
      [box.right - inset, box.top + inset],
      [box.left + inset, box.bottom - inset],
      [box.right - inset, box.bottom - inset],
    ] as const;
    let covered = "";
    for (const [x, y] of points) {
      if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
      const top = document.elementFromPoint(x, y);
      // A rounded corner belongs to what is behind it, so anything it sits in counts too.
      if (top !== null && !el.contains(top) && !top.contains(el)) {
        covered = top.outerHTML.slice(0, 80);
      }
    }
    return {
      name: (el.getAttribute("aria-label") ?? el.textContent ?? "").trim().slice(0, 40) || el.outerHTML.slice(0, 60),
      index: Number(el.getAttribute("data-tab-order") ?? -1),
      ring: `${style.outlineStyle} ${style.outlineWidth}`,
      covered,
      inWindow: box.bottom > 0 && box.top < innerHeight && box.right > 0 && box.left < innerWidth,
    };
  });
}

/** Tabs through the whole page one way, and gives every stop. */
async function tabThrough(page: Page, key: "Tab" | "Shift+Tab", most: number): Promise<Stop[]> {
  const stops: Stop[] = [];
  for (let i = 0; i <= most; i++) {
    await page.keyboard.press(key);
    const stop = await focused(page);
    if (stop === null) break;
    // Round again: the browser goes back to the first with nothing else in its window.
    if (stop.index === 0 && key === "Tab") break;
    if (stops.some((seen) => seen.index === stop.index)) break;
    stops.push(stop);
  }
  return stops;
}

export function testEveryPage(pages: readonly string[]) {
  for (const [window, viewport] of [
    ["a desktop window", { width: 1280, height: 800 }],
    ["400% zoom", { width: 320, height: 256 }],
  ] as const) {
    test.describe(`keyboard, in ${window}`, () => {
      test.use({ viewport });
      for (const path of pages) {
        test(`${path}: Tab reaches everything in order, always in sight, and Shift+Tab goes back`, async ({ page }) => {
          test.setTimeout(90_000);
          await open(page, path);
          const count = await markTabbable(page);
          expect(count).toBeGreaterThan(3);

          // From the top: a page opened at a finding starts with focus on it.
          await page.locator(".skip-link").focus();
          const there = [(await focused(page))!, ...(await tabThrough(page, "Tab", count + 5))];
          expect(there[0]!.name).toBe("Skip to main content");
          // Everything, once each, in the page's order: nothing skipped, and no trap.
          expect(there.map((stop) => stop.index)).toEqual(Array.from({ length: count }, (_, index) => index));
          for (const stop of there) {
            // The focus ring: 3px, solid (2.4.7, 2.4.13).
            expect.soft(stop.ring, `${stop.name}'s focus ring`).toBe("solid 3px");
            // In the window, and nothing over any of it (2.4.11, 2.4.12).
            expect.soft(stop.inWindow, `${stop.name} is in the window`).toBe(true);
            expect.soft(stop.covered, `${stop.name} is covered`).toBe("");
          }

          const last = there[there.length - 1]!.index;
          await page.locator(`[data-tab-order="${last}"]`).focus();
          const back = await tabThrough(page, "Shift+Tab", count + 5);
          expect(back.map((stop) => stop.index)).toEqual(Array.from({ length: last }, (_, index) => last - 1 - index));
        });
      }
    });
  }

  test.describe("sound HTML", () => {
    for (const path of pages) {
      test(`${path}: headings, landmarks, names, ids and lists`, async ({ page }) => {
        await open(page, path);
        await openEverything(page);
        expect(await page.evaluate(problems)).toEqual([]);
        // Every word at 7:1, or 4.5:1 when it is large (1.4.6), what starts shut included.
        const faint = (await textColours(page, "body *"))
          .filter(({ own, colour, ground, large }) => own && contrast(colour, ground) < (large ? 4.5 : 7))
          .map(({ text, colour, ground }) => `“${text}”: ${colour} on ${ground}`);
        expect(faint).toEqual([]);
        // The title names the page, then the site (2.4.2).
        await expect(page).toHaveTitle(/WCAG Checker/);
      });
    }
  });
}

/** What is wrong with the page's HTML, in words. */
function problems(): string[] {
  const found: string[] = [];
  const shown = (el: Element) => el.checkVisibility({ visibilityProperty: true });
  const say = (el: Element) => el.outerHTML.slice(0, 90);

  // One level 1 heading, and no level skipped on the way down (1.3.1, 2.4.10).
  const headings = [...document.querySelectorAll("h1, h2, h3, h4, h5, h6")].filter(shown);
  const ones = headings.filter((h) => h.tagName === "H1").length;
  if (ones !== 1) found.push(`${ones} level 1 headings`);
  headings.forEach((heading, index) => {
    if (index === 0) return;
    const [before, now] = [headings[index - 1]!, heading].map((h) => Number(h.tagName[1]));
    if (now! > before! + 1) found.push(`level ${before} then ${now}: ${say(heading)}`);
    if ((heading.textContent ?? "").trim() === "") found.push(`empty heading: ${say(heading)}`);
  });

  // The landmarks, once each, and every navigation named.
  for (const [what, selector] of [
    ["banner", "body > header, body > div > header"],
    ["main", "main"],
    ["content info", "body > footer, body > div > footer"],
  ] as const) {
    const count = document.querySelectorAll(selector).length;
    if (count !== 1) found.push(`${count} ${what} landmarks`);
  }
  const navNames = [...document.querySelectorAll("nav")].map((nav) => nav.getAttribute("aria-label") ?? "");
  if (navNames.includes("")) found.push("a navigation with no name");
  if (new Set(navNames).size !== navNames.length) found.push(`navigations with one name: ${navNames.join(", ")}`);

  // Ids used once, and everything that points at one finds it (4.1.2).
  const ids = [...document.querySelectorAll("[id]")].map((el) => el.id);
  for (const id of new Set(ids.filter((id, index) => ids.indexOf(id) !== index))) found.push(`id used twice: ${id}`);
  for (const attribute of ["aria-controls", "aria-labelledby", "aria-describedby", "for"]) {
    for (const el of document.querySelectorAll(`[${attribute}]`)) {
      for (const id of el.getAttribute(attribute)!.split(/\s+/)) {
        if (document.getElementById(id) === null) found.push(`${attribute}="${id}" points at nothing: ${say(el)}`);
      }
    }
  }

  // Every control and picture has a name, and the order is the page's own.
  for (const el of document.querySelectorAll<HTMLElement>("a[href], button, summary")) {
    if (shown(el) && (el.getAttribute("aria-label") ?? el.textContent ?? "").trim() === "") {
      found.push(`no name: ${say(el)}`);
    }
  }
  for (const field of document.querySelectorAll<HTMLInputElement>("input:not([type='hidden']), select, textarea")) {
    if ((field.labels?.length ?? 0) === 0 && !field.hasAttribute("aria-label")) found.push(`no label: ${say(field)}`);
  }
  for (const img of document.querySelectorAll("img:not([alt])")) found.push(`no alt: ${say(img)}`);
  for (const el of document.querySelectorAll<HTMLElement>("[tabindex]")) {
    if (el.tabIndex > 0) found.push(`tabindex above 0: ${say(el)}`);
  }

  // A list holds only its items, and no control sits inside another.
  for (const list of document.querySelectorAll("ul, ol")) {
    for (const child of list.children) {
      if (child.tagName !== "LI") found.push(`in a list but not an item: ${say(child)}`);
    }
  }
  for (const el of document.querySelectorAll("a a, a button, button a, button button, label button")) {
    found.push(`a control inside a control: ${say(el)}`);
  }
  // Two links with the same words go to the same place (2.4.9), wherever they are.
  const places = new Map<string, string>();
  for (const link of document.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    if (!shown(link)) continue;
    const words = (link.getAttribute("aria-label") ?? link.textContent ?? "").replace(/\s+/g, " ").trim();
    const other = places.get(words);
    if (other !== undefined && other !== link.href) found.push(`“${words}” goes to ${other} and ${link.href}`);
    places.set(words, link.href);
  }
  if (document.documentElement.lang !== "en-GB") found.push(`lang="${document.documentElement.lang}"`);
  return found;
}
