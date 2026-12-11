// The landing page's questions (and, below, a phone's lists) open and shut with a slide (their height) and a fade, and the
// plus turns into a minus; with reduced motion they open at once (2.3.3). Nothing slides as
// the page loads: only once a question is used.
import { expect, test, type Locator, type Page } from "@playwright/test";

const question = (page: Page) =>
  page.getByRole("region", { name: "Before you scan" }).getByRole("heading", { level: 3 }).nth(1).getByRole("button");

async function answerOf(page: Page, button: Locator): Promise<Locator> {
  return page.locator(`#${await button.getAttribute("aria-controls")}`);
}

const height = (locator: Locator) => locator.evaluate((el) => el.getBoundingClientRect().height);

/** The answer's question, with everything under it, as tall as it is drawn. */
const itemHeight = (button: Locator) =>
  button.evaluate((el) => el.closest(".accordion-item")!.getBoundingClientRect().height);

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("slides an answer open and shut, part-way first", async ({ page }) => {
    await page.goto("/");
    const button = question(page);
    const answer = await answerOf(page, button);
    await expect(answer).toBeHidden();
    await button.click();
    expect(await answer.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/0\.45s/);
    // Caught part-way: not yet its full height.
    const early = await height(answer);
    await page.waitForTimeout(700);
    const full = await height(answer);
    expect(early).toBeLessThan(full);
    expect(full).toBeGreaterThan(20);
    await expect(answer).toBeVisible();

    await button.click();
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await expect(answer).toBeHidden();
  });

  test("slides all of the answer's space, so nothing jumps in or out", async ({ page }) => {
    await page.goto("/");
    const button = question(page);
    const answer = await answerOf(page, button);
    const shut = await itemHeight(button);
    await button.click();
    await expect.poll(() => answer.evaluate((el) => getComputedStyle(el).opacity)).toBe("1");
    await page.waitForTimeout(500);
    // The question grew by exactly the answer's height: the space under the text is inside the
    // answer, which slides, not a margin outside it, which would appear at once.
    expect((await itemHeight(button)) - shut).toBeCloseTo(await height(answer), 0);
  });
});

for (const [what, path, width, name, list] of [
  ["a phone's report sections", "/example/", 390, /Sections|Close/, "#report-tabs-panel"],
  ["a tablet's report sections", "/example/", 800, /^More/, "#report-tabs-checks"],
  ["a phone's footer links", "/example/", 390, /^Use WCAG Checker$/, ".footer-group:first-child ul"],
] as const) {
  test.describe(what, () => {
    test.use({ viewport: { width, height: 800 } });
    /** Counts the moves the list itself makes from now on: started, not caught part-way, so nothing races. */
    const watch = (page: Page) =>
      page.locator(list).evaluate((el) => {
        el.addEventListener("transitionrun", (event) => {
          if (event.target !== el) return;
          el.setAttribute(
            "data-moves",
            `${el.getAttribute("data-moves") ?? ""} ${(event as TransitionEvent).propertyName}`,
          );
        });
      });
    const moves = (page: Page) => page.locator(list).getAttribute("data-moves");

    test("move as they open and shut", async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: "no-preference" });
      await page.goto(path);
      await watch(page);
      const button = page.getByRole("button", { name });
      await button.click();
      await expect.poll(() => moves(page)).toMatch(/clip-path|height|block-size/);
      await expect(page.locator(list)).toBeVisible();
      await page.waitForTimeout(700);
      await page.locator(list).evaluate((el) => el.removeAttribute("data-moves"));

      await button.click();
      // Its going is part of the move ("display"), so it is drawn until the end.
      await expect.poll(() => moves(page)).toMatch(/display/);
      await expect.poll(() => moves(page)).toMatch(/clip-path|height|block-size/);
      await expect(page.locator(list)).toBeHidden();
      await page.close();
    });

    test("keep focus in sight when Tab is pressed as they shut", async ({ browser }) => {
      const page = await browser.newPage({ viewport: { width, height: 800 }, reducedMotion: "no-preference" });
      await page.goto(path);
      const button = page.getByRole("button", { name });
      await button.focus();
      await page.keyboard.press("Enter");
      await page.waitForTimeout(700);
      await page.keyboard.press("Enter");
      await page.keyboard.press("Tab");
      await page.waitForTimeout(700);
      await expect(page.locator(":focus")).toBeVisible();
      expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe("BODY");
      await page.close();
    });

    test("open and shut at once with reduced motion", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await page.goto(path);
      await watch(page);
      const button = page.getByRole("button", { name });
      await button.click();
      await expect(page.locator(list)).toBeVisible();
      await button.click();
      await expect(page.locator(list)).toBeHidden();
      await page.waitForTimeout(100);
      expect(await moves(page)).toBeNull();
    });
  });
}

test("opens an answer at once with reduced motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  const button = question(page);
  const answer = await answerOf(page, button);
  await button.click();
  expect(await answer.evaluate((el) => getComputedStyle(el).transitionDuration)).toMatch(/^0s/);
  const right = await height(answer);
  await page.waitForTimeout(450);
  expect(await height(answer)).toBe(right);
});

test("shows every answer until the page's JavaScript runs", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("/");
  const faq = page.getByRole("region", { name: "Before you scan" });
  const buttons = faq.getByRole("heading", { level: 3 }).getByRole("button");
  await expect(buttons).toHaveCount(7);
  for (const button of await buttons.all()) {
    await expect(await answerOf(page, button)).toBeVisible();
  }
  await context.close();
});
