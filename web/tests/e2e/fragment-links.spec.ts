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

for (const name of ["See this finding in the example report", "See these fixes in the example report"]) {
  test(`the home page's “${name}”: the finding opens with focus on its heading`, async ({ page }) => {
    await page.goto("/");
    const link = page.getByRole("main").getByRole("link", { name });
    // The finding's anchor, as its heading's id has it.
    const fragment = ((await link.getAttribute("href")) ?? "").split("#")[1] ?? "";
    expect(fragment).toMatch(/^finding-/);
    await link.focus();
    await link.press("Enter");
    await expect.poll(() => decodeURIComponent(new URL(page.url()).hash)).toBe(`#${decodeURIComponent(fragment)}`);
    // A plain <a> (SiteLink): the browser loads the example afresh, as any link to a place on
    // another page does, rather than next/link swapping the page in and only scrolling.
    await page.waitForLoadState();
    const loaded = await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.name ?? "");
    expect(new URL(loaded).pathname).toBe("/example/");
    // The report focuses the finding's heading as it opens.
    const heading = page.getByRole("heading", { level: 2 }).and(page.locator(`[id="${fragment}"]`));
    await expect(heading).toBeFocused();
    await expectTabGoesOnFrom(heading);
  });
}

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
