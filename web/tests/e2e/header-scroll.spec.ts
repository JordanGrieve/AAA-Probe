// The site header slides away as the page scrolls down and comes back as soon as it scrolls up,
// on every width; on a short window it scrolls away with the page. Whatever is focused or
// linked to is never left under it (2.4.11, 2.4.12).
import { expect, test, type Page } from "@playwright/test";

// Without the slide, so where the header is can be read the moment it moves.
test.use({ reducedMotion: "reduce" });

const top = (page: Page) => page.locator(".site-header").evaluate((h) => h.getBoundingClientRect().top);
const bottom = (page: Page) => page.locator(".site-header").evaluate((h) => h.getBoundingClientRect().bottom);

/** Opens a page and waits for the header's script to start (it measures the header first). */
async function open(page: Page, path: string) {
  await page.goto(path);
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--header-now")))
    .not.toBe("");
}

for (const viewport of [
  { width: 1280, height: 800 },
  { width: 390, height: 800 },
]) {
  test(`hides on a scroll down and shows on a scroll up, ${viewport.width}px wide`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await open(page, "/example/audit/");
    expect(await top(page)).toBe(0);
    await page.mouse.wheel(0, 1200);
    await expect.poll(() => bottom(page)).toBeLessThanOrEqual(0);
    await expect(page.locator("html")).toHaveAttribute("data-header", "hidden");
    await page.mouse.wheel(0, -200);
    await expect.poll(() => top(page)).toBe(0);
    await expect(page.locator("html")).not.toHaveAttribute("data-header");
    // Still part-way down the page: it sticks there, it didn't just scroll into view.
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
  });
}

test("scrolls away with the page on a short window, so it never covers much of it", async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 380 });
  await open(page, "/example/audit/");
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => bottom(page)).toBeLessThanOrEqual(0);
  await page.mouse.wheel(0, -200);
  await page.waitForTimeout(200);
  expect(await bottom(page)).toBeLessThanOrEqual(0);
  expect(await page.locator(".site-header").evaluate((h) => getComputedStyle(h).position)).toBe("static");
});

test("comes back when focus moves into it", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "/example/audit/");
  await page.mouse.wheel(0, 1200);
  await expect.poll(() => bottom(page)).toBeLessThanOrEqual(0);
  await page.locator(".site-header .brand").focus();
  await expect.poll(() => top(page)).toBe(0);
});

test("leaves a control focused above the window clear of the header that comes back (2.4.11)", async ({ page }) => {
  for (const viewport of [
    { width: 1280, height: 800 },
    { width: 390, height: 800 },
  ]) {
    await page.setViewportSize(viewport);
    await open(page, "/example/audit/");
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.locator("html")).toHaveAttribute("data-header", "hidden");
    // Focusing it scrolls the page up to it, which brings the header back.
    const control = page.getByTestId("chart-coverage").getByRole("link", { name: "The coverage table" });
    await control.focus();
    await expect.poll(() => top(page)).toBe(0);
    // Clear of the header and of the report's tab bar under it (which sticks on the wide window).
    const edge = await page.evaluate(() =>
      Math.max(
        document.querySelector(".site-header")!.getBoundingClientRect().bottom,
        getComputedStyle(document.querySelector(".report-tabs")!).position === "sticky"
          ? document.querySelector(".report-tabs")!.getBoundingClientRect().bottom
          : 0,
      ),
    );
    await expect.poll(() => control.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(edge);
  }
});

/** The bottom of whatever sticks over the top of the page: the header, and the report's tab bar. */
const coverBottom = (page: Page) =>
  page.evaluate(() =>
    Math.max(
      document.querySelector(".site-header")!.getBoundingClientRect().bottom,
      document.querySelector(".report-tabs")!.getBoundingClientRect().bottom,
    ),
  );

test("leaves a heading it links to clear of the header and the tab bar", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "/example/audit/");
  // The coverage chart's link to the table: it opens the Coverage tab at its heading.
  await page.getByTestId("chart-coverage").getByRole("link", { name: "The coverage table" }).click();
  await expect(page.locator("#coverage-heading")).toBeFocused();
  await expect(page).toHaveURL(/\?tab=coverage$/);
  const covered = await coverBottom(page);
  await expect
    .poll(() => page.locator("#coverage-heading").evaluate((h) => h.getBoundingClientRect().top))
    .toBeGreaterThanOrEqual(covered);
});

test("leaves a heading it links to from far down the page clear of the header that comes back", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await open(page, "/example/audit/");
  const link = page.getByTestId("chart-fixes").getByRole("link", { name: "What to fix first" });
  await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  await expect(page.locator("html")).toHaveAttribute("data-header", "hidden");
  // Up to "What to fix first": the page scrolls up, so the header comes back over it.
  await link.click();
  await expect(page.locator("#fix-first-heading")).toBeFocused();
  await expect.poll(() => top(page)).toBe(0);
  const covered = await coverBottom(page);
  await expect
    .poll(() => page.locator("#fix-first-heading").evaluate((h) => h.getBoundingClientRect().top))
    .toBeGreaterThanOrEqual(covered);
});
