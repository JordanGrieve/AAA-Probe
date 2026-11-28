// The landing page's questions open and shut with a slide (their height) and a fade, and the
// plus turns into a minus; with reduced motion they open at once (2.3.3).
import { expect, test, type Page } from "@playwright/test";

const question = (page: Page) => page.getByRole("region", { name: "Before you scan" }).locator("details").nth(1);
const contentTransition = (page: Page) =>
  question(page).evaluate((d) => getComputedStyle(d, "::details-content").transitionDuration);

test("slides an answer open and shut, part-way first", async ({ page }) => {
  await page.goto("/");
  expect(await contentTransition(page)).toMatch(/0\.3s/);
  await question(page).locator("summary").click();
  // Caught part-way: taller than shut, not yet its full height.
  const early = await question(page).evaluate((d) => d.getBoundingClientRect().height);
  await page.waitForTimeout(450);
  const full = await question(page).evaluate((d) => d.getBoundingClientRect().height);
  const summary = await question(page)
    .locator("summary")
    .evaluate((s) => s.getBoundingClientRect().height);
  expect(early).toBeLessThan(full);
  expect(full).toBeGreaterThan(summary + 20);
  await expect(question(page).locator("p")).toBeVisible();

  await question(page).locator("summary").click();
  await expect.poll(() => question(page).evaluate((d) => d.getBoundingClientRect().height)).toBeLessThan(summary + 4);
  await expect(question(page)).not.toHaveAttribute("open");
});

test("opens an answer at once with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  expect(await contentTransition(page)).toMatch(/^0s/);
  await question(page).locator("summary").click();
  const right = await question(page).evaluate((d) => d.getBoundingClientRect().height);
  await page.waitForTimeout(450);
  expect(await question(page).evaluate((d) => d.getBoundingClientRect().height)).toBe(right);
});
