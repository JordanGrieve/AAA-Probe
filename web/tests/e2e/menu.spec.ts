// The site's links on a narrow window: folded behind a "Menu" button (a disclosure). Open, they
// fill the window, sliding in from the right, and the page behind is inert. On a wide window
// the links show as they are.
import { expect, test, type Page } from "@playwright/test";

const site = (page: Page) => page.getByRole("navigation", { name: "Site" });
const menu = (page: Page) => site(page).getByRole("button", { name: "Menu" });
const panel = (page: Page) => page.locator("#site-menu");

test.describe("site menu on a narrow window", () => {
  // Without the slide, so where things are can be measured the moment the menu opens.
  test.use({ viewport: { width: 390, height: 800 }, reducedMotion: "reduce" });

  test("folds the links behind a Menu button, which opens them over the whole window", async ({ page }) => {
    await page.goto("/");
    const links = site(page).getByRole("link", { includeHidden: true });
    await expect(menu(page)).toBeVisible();
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menu(page)).toHaveAttribute("aria-controls", "site-menu");
    await expect(links).toHaveCount(2);
    for (const link of await links.all()) await expect(link).toBeHidden();

    await menu(page).click();
    await expect(menu(page)).toHaveAttribute("aria-expanded", "true");
    expect(await panel(page).boundingBox()).toEqual({ x: 0, y: 0, width: 390, height: 800 });
    await expect(links).toHaveText(["Example report", "Why not an overlay"]);
    for (const link of await links.all()) {
      await expect(link).toBeVisible();
      // Each a full-width line, at least 44px tall (2.5.5), inside the window (1.4.10).
      const box = (await link.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(390);
    }
    // The button stays on top of the panel, to close it.
    await menu(page).click();
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
    await expect(links.first()).toBeHidden();
  });

  test("makes the page behind inert and still while open, and gives it back when shut", async ({ page }) => {
    await page.goto("/");
    await menu(page).click();
    await expect(page.locator("main")).toHaveAttribute("inert", "");
    await expect(page.locator("footer.site-footer")).toHaveAttribute("inert", "");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).toBe("hidden");
    await page.keyboard.press("Escape");
    await expect(page.locator("main")).not.toHaveAttribute("inert");
    await expect(page.locator("footer.site-footer")).not.toHaveAttribute("inert");
    expect(await page.evaluate(() => getComputedStyle(document.documentElement).overflow)).not.toBe("hidden");
  });

  test("closes on Escape with focus back on the button, and from the keyboard reaches each link", async ({ page }) => {
    await page.goto("/");
    await menu(page).focus();
    await page.keyboard.press("Enter");
    await expect(menu(page)).toHaveAttribute("aria-expanded", "true");
    await page.keyboard.press("Tab");
    await expect(site(page).getByRole("link", { name: "Example report" })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menu(page)).toBeFocused();
  });

  test("closes on Escape from the header's logo link too, which is outside the menu", async ({ page }) => {
    await page.goto("/");
    await menu(page).click();
    await expect(menu(page)).toHaveAttribute("aria-expanded", "true");
    const home = page.getByRole("banner").getByRole("link").first();
    await home.focus();
    await expect(home).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
    await expect(menu(page)).toBeFocused();
  });

  test("closes when a link is chosen, and when the window widens past the menu", async ({ page }) => {
    await page.goto("/");
    await menu(page).click();
    await site(page).getByRole("link", { name: "Example report" }).click();
    await expect(page).toHaveURL(/\/example\/$/);
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator("main")).not.toHaveAttribute("inert");

    await menu(page).click();
    await page.setViewportSize({ width: 1280, height: 800 });
    await expect(page.locator("main")).not.toHaveAttribute("inert");
    await expect(site(page).getByRole("link", { name: "Example report" })).toBeVisible();
    await page.setViewportSize({ width: 390, height: 800 });
    await expect(menu(page)).toHaveAttribute("aria-expanded", "false");
  });

  test("starts its links below the header when the header wraps onto two lines, as at 400% zoom", async ({ page }) => {
    // 400% zoom of a 1280×1024 window: the logo and the Menu button no longer fit on one line.
    await page.setViewportSize({ width: 320, height: 256 });
    await page.goto("/");
    await menu(page).click();
    await expect(menu(page)).toHaveAttribute("aria-expanded", "true");
    const header = (await page.locator(".site-header").boundingBox())!;
    const button = (await menu(page).boundingBox())!;
    expect(header.height).toBeGreaterThan(64);
    for (const link of await site(page).getByRole("link").all()) {
      // Neither the link nor its 3px focus ring (2px away) is under the button (1.4.10, 2.4.11).
      const box = (await link.boundingBox())!;
      expect(box.y - 5).toBeGreaterThanOrEqual(button.y + button.height);
    }
  });

  test("shows the links as they are when the page's JavaScript doesn't run", async ({ browser }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, viewport: { width: 390, height: 800 } });
    const page = await context.newPage();
    await page.goto("/");
    await expect(site(page).getByRole("link", { name: "Example report" })).toBeVisible();
    await expect(menu(page)).toBeHidden();
    await context.close();
  });
});

test.describe("site menu animation", () => {
  test.use({ reducedMotion: "no-preference" });
  test.use({ viewport: { width: 390, height: 800 } });

  test("slides in from the right and out again, and doesn't slide as the page loads", async ({ page }) => {
    await page.goto("/");
    const slide = () => panel(page).evaluate((el) => getComputedStyle(el).transitionDuration);
    // Shut, it waits off the window to the right: put there at once, not slid there.
    await expect(menu(page)).toBeVisible();
    expect(await slide()).toMatch(/^0s/);
    expect(await panel(page).evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThanOrEqual(390);
    await menu(page).click();
    expect(await slide()).toMatch(/0\.32s/);
    // Part-way in, then all the way.
    await expect.poll(() => panel(page).evaluate((el) => el.getBoundingClientRect().left)).toBe(0);
    await menu(page).click();
    await expect.poll(() => panel(page).evaluate((el) => el.getBoundingClientRect().left)).toBeGreaterThanOrEqual(390);
    await expect(panel(page)).toBeHidden();
  });

  test("never scrolls sideways while its links slide in, so a phone shows no scroll indicator", async ({ page }) => {
    await page.goto("/");
    await menu(page).click();
    const widths: string[] = [];
    for (let i = 0; i < 8; i++) {
      widths.push(await panel(page).evaluate((el) => `${el.scrollWidth}/${el.clientWidth}`));
      await page.waitForTimeout(40);
    }
    expect(widths.filter((w) => w.split("/")[0] !== w.split("/")[1])).toEqual([]);
  });

  test("opens and closes at once, with nothing sliding, for reduced motion (2.3.3)", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await menu(page).click();
    expect(await panel(page).evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/);
    const items = await panel(page)
      .locator("li")
      .evaluateAll((all) => all.map((li) => getComputedStyle(li).transitionDuration));
    expect(items.every((d) => /^0s/.test(d))).toBe(true);
  });
});

test("shows the links, with no Menu button, on a wide window", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  await expect(menu(page)).toBeHidden();
  await expect(site(page).getByRole("link", { name: "Example report" })).toBeVisible();
});
