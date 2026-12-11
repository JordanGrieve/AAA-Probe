// The Keyboard tab: the order Tab took through the page (the engine's keyboard walk of its
// self-test page, bundled as /example/keyboard/), on the screenshot and in a list, with the
// keyboard and voice findings, and the same findings in the lists everywhere else.
import { expect, test, type Page } from "@playwright/test";
import { contrast } from "../contrast";
import { fixtureJson } from "../fixtures";
import { textColours } from "../ground";
import { bannedWordsIn } from "../wording";

const report = fixtureJson("interaction");
const stops = report.interaction!.keyboard.tabOrder;
const nav = (page: Page) => page.getByRole("navigation", { name: "In this report" });

test("lists every stop Tab reached, in order, with its name, role and findings", async ({ page }) => {
  await page.goto("/example/keyboard/");
  await nav(page).getByRole("link", { name: "Keyboard" }).click();
  await expect(page).toHaveURL(/\?tab=keyboard$/);
  await expect(page.getByRole("heading", { level: 2, name: "Keyboard: the order Tab takes" })).toBeVisible();
  await expect(page.getByTestId("keyboard-walk")).toHaveText(
    `WCAG Checker pressed Tab from the top of the page and reached ${stops.length} stops, then the end of the page.`,
  );

  const list = page.getByRole("list", { name: "Tab order" });
  const items = list.locator(":scope > li");
  await expect(items).toHaveCount(stops.length);
  await expect(items.first()).toContainText("Stop 1: “Early stop”");
  const email = items.filter({ hasText: "“Your address”" });
  await expect(email).toContainText("textbox");
  await expect(email.getByRole("link", { name: "A form field's name leaves out its visible label" })).toBeVisible();
  await expect(email).toContainText("Failed");

  // A finding's link opens it.
  await email.getByRole("link", { name: "A form field's name leaves out its visible label" }).click();
  await expect(page.getByRole("heading", { level: 2, name: /visible label/ })).toBeFocused();
  await expect(page.locator("section.detail")).toContainText("WCAG Checker's voice control check rule");
  await expect(page.locator("section.detail")).toContainText("What WCAG Checker measured");
});

test("numbers each stop on the screenshot, as a picture the list repeats in words", async ({ page }) => {
  await page.goto("/example/keyboard/?tab=keyboard");
  const map = page.locator(".tab-map");
  await expect(map.getByRole("img")).toHaveAttribute("alt", /each tab stop outlined and numbered/);
  // The outlines are decoration (aria-hidden), with no role or name to find them by.
  const markers = map.locator(".screenshot-marker");
  await expect(markers).toHaveCount(stops.filter((s) => s.box !== null).length);
  await expect(markers.first().locator("..")).toHaveAttribute("aria-hidden", "true");
  await expect(map.locator(".screenshot-marker-failed")).not.toHaveCount(0);

  // Each outline sits on its element: stop 5's box, scaled to the drawn picture.
  // The screenshot fills the frame the outlines are placed in.
  const frame = (await map.getByRole("img").boundingBox())!;
  const five = stops.find((s) => s.index === 5)!;
  const marker = (await markers.filter({ hasText: /^5$/ }).boundingBox())!;
  const scale = frame.width / report.evidence!.width;
  expect(Math.abs(marker.x - (frame.x + five.box!.x * scale))).toBeLessThan(2);
  expect(Math.abs(marker.y - (frame.y + five.box!.y * scale))).toBeLessThan(2);
});

test("links to the keyboard and voice findings in the Failed and Needs a human lists", async ({ page }) => {
  await page.goto("/example/keyboard/?tab=keyboard");
  const counts = page.getByTestId("keyboard-counts");
  const keyboardFailed = report.interaction!.failed.filter((f) => f.probe === "keyboard").length;
  await counts.getByRole("link", { name: `${keyboardFailed} failures` }).click();
  // Filters alone imply the Failed list, so the address carries only the filter.
  await expect(page).toHaveURL(/probe=keyboard/);
  await expect(nav(page).getByRole("link", { name: /^Failed/ })).toHaveAttribute("aria-current", "page");
  await expect(page.locator("#findings .filter-status")).toContainText("Filtered to found by WCAG Checker's keyboard");
  await expect(page.locator('.finding[data-state="failed"]:not(.screen-hidden)')).toHaveCount(keyboardFailed);
});

test("has no verdict words, and fits a 320px window without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/example/keyboard/?tab=keyboard");
  await expect(page.getByTestId("keyboard-walk")).toBeVisible();
  expect(bannedWordsIn(await page.locator("#keyboard").innerText(), true)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("the stops' numbers are 7:1 on their circles, whatever was found there", async ({ page }) => {
  await page.goto("/example/keyboard/?tab=keyboard");
  await expect(page.locator(".evidence-number").first()).toBeVisible();
  const numbers = await textColours(page, ".evidence-number, .screenshot-marker-number");
  // Indigo, red and orange.
  expect(new Set(numbers.map(({ ground }) => ground)).size).toBe(3);
  for (const { text, colour, ground } of numbers) {
    expect(contrast(colour, ground), `${text}: ${colour} on ${ground}`).toBeGreaterThanOrEqual(7);
  }
});

test("says how many stops a filter leaves, in the report's live region", async ({ page }) => {
  await page.goto("/example/keyboard/?tab=keyboard");
  const found = page.getByRole("button", { name: /with something found$/ });
  await found.click();
  await expect(page.locator(".report > [role='status']")).toHaveText(/^Showing \d+ of 19 stops\.$/);
  const left = Number(/^[0-9]+/.exec(await found.innerText())![0]);
  expect(left).toBeGreaterThan(0);
  await expect(page.locator(".evidence-item:visible")).toHaveCount(left);
  await page.getByRole("button", { name: "All 19 stops" }).click();
  await expect(page.locator(".report > [role='status']")).toHaveText("Showing all 19 stops.");
});
