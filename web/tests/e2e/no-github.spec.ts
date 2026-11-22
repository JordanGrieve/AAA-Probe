// The site says nothing about GitHub and links nowhere on github.com while the repository (and
// the Probe GitHub Action in it) is private: a visitor would only find GitHub's 404.
import { expect, test } from "@playwright/test";

for (const path of ["/", "/view/", "/example/", "/example/audit/?tab=failed", "/scan/?id=00000000-0000-4000-8000-000000000001"]) {
  test(`has no GitHub text or link on ${path}`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator("main")).toBeVisible();
    const text = await page.evaluate(() => document.body.innerText);
    expect(text).not.toMatch(/github/i);
    const hrefs = await page.locator("a[href]").evaluateAll((links) => links.map((a) => a.getAttribute("href") ?? ""));
    expect(hrefs.filter((href) => /github\.com/i.test(href))).toEqual([]);
  });
}
