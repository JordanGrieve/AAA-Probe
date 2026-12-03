// The site's name and mark: the logo in the header and footer, the favicons, and the wordmark's
// font, which is served by the site itself so a visit makes no third-party request.
import { expect, test } from "@playwright/test";

test.describe("brand", () => {
  test("shows the mark beside the name, which stays the link's whole name", async ({ page }) => {
    await page.goto("/");
    const home = page.getByRole("banner").getByRole("link", { name: "WCAG Checker", exact: true });
    await expect(home).toHaveAttribute("href", "/");
    const mark = home.locator("svg.brand-mark");
    await expect(mark).toBeVisible();
    await expect(mark).toHaveAttribute("aria-hidden", "true");
    expect(await mark.boundingBox()).toMatchObject({ width: 32, height: 32 });
    await expect(page.getByRole("contentinfo").locator("svg.brand-mark")).toBeVisible();
    // White on the indigo, from the colour tokens (globals.css), not written in the markup.
    for (const drawn of [mark, page.getByRole("contentinfo").locator("svg.brand-mark")]) {
      expect(await drawn.locator("rect").evaluate((el) => getComputedStyle(el).fill)).toBe("rgb(55, 48, 163)");
      expect(await drawn.locator("path").evaluate((el) => getComputedStyle(el).stroke)).toBe("rgb(255, 255, 255)");
    }
  });

  test("links a favicon, an SVG icon and an Apple touch icon, and each is served", async ({ page, request }) => {
    await page.goto("/");
    const icons = await page
      .locator('link[rel="icon"], link[rel="apple-touch-icon"]')
      .evaluateAll((links) =>
        links.map((l) => ({ rel: l.getAttribute("rel"), type: l.getAttribute("type"), href: l.getAttribute("href")! })),
      );
    expect(icons.map((i) => `${i.rel} ${i.type}`).sort()).toEqual([
      "apple-touch-icon image/png",
      "icon image/svg+xml",
      "icon image/x-icon",
    ]);
    for (const icon of icons) {
      const response = await request.get(icon.href);
      expect(response.status(), icon.href).toBe(200);
      expect((await response.body()).length, icon.href).toBeGreaterThan(100);
    }
  });

  test("draws the wordmark in Sora, from the site itself, with no request to another site", async ({
    page,
    baseURL,
  }) => {
    const elsewhere: string[] = [];
    page.on("request", (r) => {
      if (!r.url().startsWith(baseURL!) && !r.url().startsWith("data:")) elsewhere.push(r.url());
    });
    await page.goto("/");
    await page.evaluate(() => document.fonts.ready);
    const name = page.getByRole("banner").locator(".brand-name");
    const family = await name.evaluate((el) => getComputedStyle(el).fontFamily);
    expect(family).toMatch(/Sora/);
    // The face is loaded, not only named: the browser has a Sora 800 ready to draw with.
    expect(await page.evaluate((f) => document.fonts.check(`800 22px ${f}`), family.split(",")[0]!)).toBe(true);
    expect(elsewhere).toEqual([]);
  });
});
