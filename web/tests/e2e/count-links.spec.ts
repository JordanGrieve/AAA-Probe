// The counts on the Keyboard, Narrow screen and Page structure tabs ("3 failures, 2 items for a
// person") open the Failed or Needs a human list filtered to that check. They change only the
// query, so they work like the report's own tabs: the list shows in place, with no page load
// (which would refetch a hosted report and drop focus to the top of the page), and focus moves to
// the list's heading, because the link the keyboard was on has gone with its view (2.4.3).
import { expect, test } from "@playwright/test";

const CASES = [
  { tab: "keyboard", counts: "keyboard-counts", list: /^Failed/, probe: "keyboard" },
  { tab: "reflow", counts: "reflow-counts", list: /^Failed/, probe: "reflow" },
  { tab: "structure", counts: "structure-counts", list: /^Needs a human/, probe: "structure" },
] as const;

for (const c of CASES) {
  test(`the ${c.tab} tab's first count opens its list in place, with focus on the list's heading`, async ({ page }) => {
    await page.goto(`/example/keyboard/?tab=${c.tab}`);
    // Set on this page's window: a page load would start a new window without it.
    await page.evaluate(() => Object.assign(window, { stayedOnThisPage: true }));

    const link = page.getByTestId(c.counts).getByRole("link").first();
    await link.focus();
    await page.keyboard.press("Enter");

    await expect(page).toHaveURL(new RegExp(`probe=${c.probe}`));
    await expect(
      page.getByRole("navigation", { name: "In this report" }).getByRole("link", { name: c.list }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#findings-heading")).toBeFocused();
    expect(await page.evaluate(() => "stayedOnThisPage" in window)).toBe(true);
  });
}

test("a count opened in a new tab (Ctrl+click) still goes to the list's address", async ({ page, context }) => {
  await page.goto("/example/keyboard/?tab=keyboard");
  const link = page.getByTestId("keyboard-counts").getByRole("link").first();
  const opened = context.waitForEvent("page");
  await link.click({ modifiers: ["ControlOrMeta"] });
  const other = await opened;
  await other.waitForLoadState();
  expect(other.url()).toMatch(/probe=keyboard/);
  // The first tab stayed where it was.
  await expect(page).toHaveURL(/\?tab=keyboard$/);
});
