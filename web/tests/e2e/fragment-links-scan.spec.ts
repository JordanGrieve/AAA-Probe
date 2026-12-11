// The "Scan a page" links (header, narrow menu, footer, the ways to use it) on the build with the
// hosted scan on: after following one with Enter, the next Tab goes on from the scan box (2.4.3),
// on the home page and from another page. The other links to places: fragment-links.spec.ts.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectTabGoesOnFrom } from "../focus";

const site = (page: Page) => page.getByRole("navigation", { name: "Site" });
const footer = (page: Page) => page.getByRole("navigation", { name: "Footer" });
const scanBox = (page: Page) => page.locator("#scan-url");

/** Follows `link` with the keyboard to the scan box on the home page. */
async function follow(link: Locator) {
  await link.focus();
  await link.press("Enter");
  await expect(link.page()).toHaveURL(/\/#scan-url$/);
  await link.page().waitForLoadState();
}

for (const from of ["/", "/example/"]) {
  test(`the header's, from ${from}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(from);
    await follow(site(page).getByRole("link", { name: "Scan a page" }));
    await expectTabGoesOnFrom(scanBox(page));
  });

  test(`the footer's, from ${from}`, async ({ page }) => {
    await page.goto(from);
    await follow(footer(page).getByRole("link", { name: "Scan a page" }));
    await expectTabGoesOnFrom(scanBox(page));
  });

  test(`the narrow menu's, from ${from}: the menu shuts and gives the page back`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 800 });
    await page.goto(from);
    const menu = site(page).getByRole("button", { name: "Menu" });
    await menu.focus();
    await page.keyboard.press("Enter");
    await expect(menu).toHaveAttribute("aria-expanded", "true");
    await follow(site(page).getByRole("link", { name: "Scan a page" }));
    await expect(menu).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("main")).not.toHaveAttribute("inert");
    await expectTabGoesOnFrom(scanBox(page));
  });
}

test("the landing page's last “Scan a page”, back up the same page", async ({ page }) => {
  await page.goto("/");
  const end = page.getByRole("region", { name: "See what a scan measures on your page" });
  await follow(end.getByRole("link", { name: "Scan a page" }));
  await expectTabGoesOnFrom(scanBox(page));
});

test("the overlays page's “Scan a page”, from another page", async ({ page }) => {
  await page.goto("/accessibility-overlays/");
  await follow(page.getByRole("main").getByRole("link", { name: "Scan a page" }));
  await expectTabGoesOnFrom(scanBox(page));
});

test("an example's “Scan your own page”, from another page", async ({ page }) => {
  await page.goto("/example/");
  await follow(page.getByRole("main").getByRole("link", { name: "Scan your own page" }));
  await expectTabGoesOnFrom(scanBox(page));
});
