// Links to a place on a page (/#faq-heading, /#scan-url) take the keyboard there (2.4.3): after
// following one with Enter, the next Tab goes on from the place, not from beside the link. On the
// page itself and from another page. The build these run on has no hosted scan; its "Scan a page"
// links are in fragment-links-scan.spec.ts. A report's own links to its parts (#finding-…,
// #coverage-heading) move focus to their heading: findings.spec.ts and example-report.spec.ts.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { expectTabGoesOnFrom } from "../focus";

const footer = (page: Page) => page.getByRole("navigation", { name: "Footer" });

/** Follows `link` with the keyboard, to `fragment` on the home page. */
async function follow(link: Locator, fragment: string) {
  await link.focus();
  await link.press("Enter");
  await expect(link.page()).toHaveURL(new RegExp(`/#${fragment}$`));
  await link.page().waitForLoadState();
}

const SECTIONS = [
  ["What WCAG Checker measures", "how-it-works"],
  ["What it can’t tell you", "limits-heading"],
  ["Questions", "faq-heading"],
] as const;

for (const [name, fragment] of SECTIONS) {
  test(`the footer's "${name}", on the home page: the next Tab goes on from that section`, async ({ page }) => {
    await page.goto("/");
    await follow(footer(page).getByRole("link", { name }), fragment);
    await expectTabGoesOnFrom(page.locator(`[id="${fragment}"]`));
  });
}

test(`the footer's "Questions", from another page: the next Tab goes on from the questions`, async ({ page }) => {
  await page.goto("/example/");
  await follow(footer(page).getByRole("link", { name: "Questions" }), "faq-heading");
  await expectTabGoesOnFrom(page.locator("#faq-heading"));
});

test("an example's “Scan your own page”: the next Tab goes on from the scan box", async ({ page }) => {
  await page.goto("/example/");
  await follow(page.getByRole("main").getByRole("link", { name: "Scan your own page" }), "scan-url");
  await expectTabGoesOnFrom(page.locator("#scan-url"));
});

test("the overlays page's “Scan a page”: the next Tab goes on from the scan box", async ({ page }) => {
  await page.goto("/accessibility-overlays/");
  await follow(page.getByRole("main").getByRole("link", { name: "Scan a page" }), "scan-url");
  await expectTabGoesOnFrom(page.locator("#scan-url"));
});
