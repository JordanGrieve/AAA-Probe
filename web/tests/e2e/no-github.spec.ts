// The site says nothing about GitHub and links nowhere on github.com. Decided while the repository
// was private; it is public now, and nobody has decided to link to it.
import { expect, test } from "@playwright/test";

for (const path of ["/", "/example/", "/example/audit/?tab=failed", "/scan/?id=00000000-0000-4000-8000-000000000001"]) {
  test(`has no GitHub text or link on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(/github/i);
    const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
    expect(hrefs.filter((href) => /github\.com/i.test(href))).toEqual([]);
  });
}
