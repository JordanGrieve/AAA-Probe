// The skip link takes the keyboard past the header to the page's heading, on every page (2.4.1):
// a screen reader reads that heading, not the whole of main, and the next Tab goes on from it.
// Nothing in main before the heading takes focus, so the skip passes over nothing in main.
// Without JavaScript it lands on main itself: states.spec.ts.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectTabGoesOnFrom } from "../focus";

const PAGES = [
  "/",
  "/example/",
  "/example/audit/",
  "/example/audit/?tab=failed",
  "/accessibility-overlays/",
  "/privacy/",
  "/accessibility/",
  "/scan/",
  "/r/",
  "/no-such-page/",
];

async function skip(page: Page) {
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
  await page.keyboard.press("Enter");
}

/** What in main, before `heading`, Tab could stop on. */
function focusableBefore(heading: Locator): Promise<string[]> {
  return heading.evaluate((h1) => {
    const main = h1.closest("main");
    if (main === null) return ["the heading is not in main"];
    const found: string[] = [];
    for (const element of main.querySelectorAll<HTMLElement>("*")) {
      if (element === h1) break;
      const reachable =
        element.tabIndex >= 0 &&
        !element.matches(":disabled") &&
        element.closest("[inert]") === null &&
        element.checkVisibility({ visibilityProperty: true });
      if (reachable) found.push(element.outerHTML.slice(0, 120));
    }
    return found;
  });
}

for (const path of PAGES) {
  test(`${path}: the skip link lands on the page's heading, and Tab goes on from there`, async ({ page }) => {
    await page.goto(path);
    const heading = page.getByRole("main").getByRole("heading", { level: 1 });
    await expect(heading).toHaveCount(1);
    expect(await focusableBefore(heading), "controls in main before the heading").toEqual([]);

    await skip(page);
    await expect(heading).toBeFocused();
    const ring = await heading.evaluate((el) => {
      const style = getComputedStyle(el);
      return { style: style.outlineStyle, width: parseFloat(style.outlineWidth) };
    });
    expect(ring.style, "a ring shows where the skip went").toBe("solid");
    expect(ring.width).toBeGreaterThan(0);
    await expect(heading).toBeInViewport({ ratio: 1 });
    const [headingBox, headerBox] = await Promise.all([
      heading.boundingBox(),
      page.locator(".site-header").boundingBox(),
    ]);
    expect(headingBox?.y, "the heading is below the sticky header, not under it").toBeGreaterThanOrEqual(
      (headerBox?.y ?? 0) + (headerBox?.height ?? 0),
    );

    await expectTabGoesOnFrom(heading);
  });
}
