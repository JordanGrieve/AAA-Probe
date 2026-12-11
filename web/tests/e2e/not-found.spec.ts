// The page for an address the site doesn't have (src/app/not-found.tsx, written as out/404.html).
// scripts/serve.mjs sends it with status 404 for an unknown address, as Vercel does.
import { expect, test } from "@playwright/test";
import { contrast } from "../contrast";
import { textColours } from "../ground";
import { bannedWordsIn } from "../wording";

test("an unknown address answers 404 with a page that says so, kept out of search results", async ({ page }) => {
  const response = await page.goto("/no-such-page/");
  expect(response?.status()).toBe(404);
  await expect(page).toHaveTitle("Page not found | WCAG Checker");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("We looked, but this page isn’t here");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  // The site's own header and footer, so the way on is where it always is.
  await expect(page.getByRole("banner")).toBeVisible();
  await expect(page.getByRole("contentinfo")).toBeVisible();
  expect(bannedWordsIn(await page.locator("main").innerText(), true)).toEqual([]);
});

test("offers the ways on, each a link that opens, at least 44 by 44px", async ({ page }) => {
  await page.goto("/no-such-page/");
  // This build has no hosted scan, so the main button goes home.
  const main = page.locator("main");
  await expect(main.locator(".button-primary")).toHaveText("Go to the home page");
  const links = page.getByRole("navigation", { name: "Other pages" }).getByRole("link");
  await expect(links).toHaveText([
    "Home, What WCAG Checker does",
    "Example report, See what a scan shows",
    "Why not an overlay, What they can’t fix, with the evidence",
  ]);
  // The big 404 is a picture of the code: the heading says it in words.
  await expect(main.locator(".not-found-code")).toHaveAttribute("aria-hidden", "true");
  for (const link of await links.all()) {
    const box = (await link.boundingBox())!;
    expect(box.height, await link.innerText()).toBeGreaterThanOrEqual(44);
    // "Home" is a short word: the target is still 44px wide (2.5.5).
    expect(box.width, await link.innerText()).toBeGreaterThanOrEqual(44);
  }
  for (const [index, path] of ["/", "/example/", "/accessibility-overlays/"].entries()) {
    await page.goto("/no-such-page/");
    const link = page.getByRole("navigation", { name: "Other pages" }).getByRole("link").nth(index);
    const response = await Promise.all([page.waitForURL((url) => url.pathname === path), link.click()]).then(() =>
      page.request.get(path),
    );
    expect(response.status(), path).toBe(200);
  }
});

test("keeps its text at 7:1, and fits a 320px window", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/no-such-page/");
  const texts = await textColours(
    page,
    "main :is(p:not(:has(a), .not-found-code), h1, h2, .way-on-label, .way-on-note)",
  );
  expect(texts.length).toBeGreaterThan(5);
  for (const { text, colour, ground } of texts) expect(contrast(colour, ground), text).toBeGreaterThanOrEqual(7);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("preloads the display font, as every other page does, so nothing moves as it arrives", async ({ request }) => {
  // Read from the built page: once it runs, React adds the link itself, too late to help.
  for (const path of ["/", "/no-such-page/"]) {
    const html = await (await request.get(path)).text();
    expect(html.match(/<link rel="preload"[^>]*as="font"/g) ?? [], path).toHaveLength(1);
  }
});
