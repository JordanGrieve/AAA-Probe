// What search engines and link previews read from each page (src/lib/site.ts and each page's
// metadata), and the page on accessibility overlays, on the built site.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

const SITE = "https://www.wcagchecker.dev";

async function head(page: Page) {
  return page.evaluate(() => {
    const attr = (selector: string, name: string) => document.querySelector(selector)?.getAttribute(name) ?? null;
    return {
      title: document.title,
      description: attr('meta[name="description"]', "content"),
      canonical: attr('link[rel="canonical"]', "href"),
      robots: attr('meta[name="robots"]', "content"),
      ogUrl: attr('meta[property="og:url"]', "content"),
      ogTitle: attr('meta[property="og:title"]', "content"),
      ogSiteName: attr('meta[property="og:site_name"]', "content"),
      ogImage: attr('meta[property="og:image"]', "content"),
      ogImageAlt: attr('meta[property="og:image:alt"]', "content"),
      ogImageWidth: attr('meta[property="og:image:width"]', "content"),
      ogImageHeight: attr('meta[property="og:image:height"]', "content"),
      twitterCard: attr('meta[name="twitter:card"]', "content"),
      twitterImage: attr('meta[name="twitter:image"]', "content"),
      jsonLd: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(
        (s) => s.textContent ?? "",
      ),
    };
  });
}

test("tells the browser the header's colour, for its own toolbar", async ({ page }) => {
  // The one colour written outside tokens.css (app/layout.tsx says why): it must be the header's token.
  const tokens = readFileSync(new URL("../../src/app/tokens.css", import.meta.url), "utf-8");
  const surface = /--color-surface:\s*(#[0-9a-f]{6});/i.exec(tokens)?.[1];
  expect(surface, "--color-surface in tokens.css").toBeDefined();
  await page.goto("/");
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute("content", surface!);
});

test.describe("pages to be found from a search", () => {
  for (const [path, words] of [
    ["/", /WCAG 2\.2 accessibility and contrast checker/],
    ["/accessibility-overlays/", /accessibility overlays and widgets/],
    ["/privacy/", /Privacy: what WCAG Checker keeps/],
  ] as const) {
    test(`${path} has its own title, description and address, the same in link previews`, async ({ page }) => {
      await page.goto(path);
      const meta = await head(page);
      expect(meta.title).toMatch(words);
      expect(meta.title).toContain("WCAG Checker");
      // Short enough that a results page shows them whole.
      expect(meta.title.length).toBeLessThanOrEqual(75);
      expect(meta.description!.length).toBeGreaterThan(80);
      expect(meta.description!.length).toBeLessThanOrEqual(160);
      expect(meta.canonical).toBe(`${SITE}${path}`);
      expect(meta.ogUrl).toBe(`${SITE}${path}`);
      expect(meta.ogSiteName).toBe("WCAG Checker");
      expect(meta.twitterCard).toBe("summary_large_image");
      expect(meta.robots).toBeNull();
      expect(bannedWordsIn(`${meta.title}\n${meta.description}`, true)).toEqual([]);
    });

    test(`${path} has a picture for link previews, at the site's own address, with words for it`, async ({
      page,
      request,
    }) => {
      await page.goto(path);
      const meta = await head(page);
      // The size link previews ask for; a smaller picture is shown as a thumbnail or not at all.
      expect(meta.ogImageWidth).toBe("1200");
      expect(meta.ogImageHeight).toBe("630");
      expect(meta.ogImage).toBe(`${SITE}/link-preview.png`);
      expect(meta.twitterImage).toBe(meta.ogImage);
      expect(meta.ogImageAlt).toContain("WCAG Checker");
      expect(bannedWordsIn(meta.ogImageAlt!, true)).toEqual([]);
      // The built site really serves it, as a PNG.
      const served = await request.get(new URL(meta.ogImage!).pathname);
      expect(served.status()).toBe(200);
      expect(served.headers()["content-type"]).toBe("image/png");
    });
  }

  test("no two of them share a title or a description", async ({ page }) => {
    const seen = [];
    for (const path of ["/", "/accessibility-overlays/", "/privacy/"]) {
      await page.goto(path);
      seen.push(await head(page));
    }
    expect(new Set(seen.map((m) => m.title)).size).toBe(3);
    expect(new Set(seen.map((m) => m.description)).size).toBe(3);
  });

  test("the home page says what the site is in structured data, with no ratings or claims", async ({ page }) => {
    await page.goto("/");
    const [data] = (await head(page)).jsonLd.map((text) => JSON.parse(text));
    const types = data["@graph"].map((item: { "@type": string }) => item["@type"]);
    expect(types).toEqual(["WebSite", "WebApplication"]);
    const app = data["@graph"][1];
    expect(app).toMatchObject({ name: "WCAG Checker", url: `${SITE}/`, offers: { price: "0" } });
    expect(app.aggregateRating).toBeUndefined();
    expect(bannedWordsIn(JSON.stringify(app), true)).toEqual([]);
  });
});

test.describe("pages kept out of search results", () => {
  for (const path of ["/scan/", "/r/", "/example/", "/example/audit/"]) {
    test(`${path} asks not to be indexed, and its links are still followed`, async ({ page }) => {
      await page.goto(path);
      expect((await head(page)).robots).toBe("noindex, follow");
    });

    // These are the links people send each other (a report, an example), and they set no
    // picture of their own: it comes from the layout.
    test(`${path} still shows the site's picture in a link preview`, async ({ page }) => {
      await page.goto(path);
      const meta = await head(page);
      expect(meta.ogImage).toBe(`${SITE}/link-preview.png`);
      expect(meta.twitterImage).toBe(meta.ogImage);
      expect(meta.twitterCard).toBe("summary_large_image");
      expect(meta.ogImageAlt).toContain("WCAG Checker");
    });
  }
});

test.describe("the overlays page", () => {
  test("explains, with its sources linked, and is linked from the footer and the questions", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Why not an overlay" }).click();
    await expect(page).toHaveURL(/\/accessibility-overlays\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      "Why we don’t recommend accessibility overlays and widgets",
    );
    await expect(page.locator("article").getByRole("heading", { level: 2 })).toHaveText([
      "What an overlay can and can’t do",
      "What the evidence says",
      "If you already have one: working alongside it",
      "Moving away from an overlay",
      "Sources",
    ]);
    const sources = page.locator(".article-sources a");
    expect(
      await sources.evaluateAll((links) => links.map((a) => new URL((a as HTMLAnchorElement).href).hostname)),
    ).toEqual(["www.ftc.gov", "www.edf-feph.org", "webaim.org", "blog.usablenet.com", "overlayfactsheet.com"]);
    // Each source is also linked where its claim is made.
    await expect(page.getByRole("region", { name: "What the evidence says" }).getByRole("link")).toHaveCount(5);

    await page.goto("/");
    await page.getByRole("heading", { name: "Will an accessibility overlay or widget fix these for me?" }).click();
    await page.getByRole("link", { name: "Why we don’t recommend overlays" }).click();
    await expect(page).toHaveURL(/\/accessibility-overlays\/$/);
  });

  test("gives no verdict and no percentage, and its text keeps 7:1", async ({ page }) => {
    await page.goto("/accessibility-overlays/");
    const article = page.locator("article");
    expect(bannedWordsIn(await article.innerText(), true)).toEqual([]);
    const ground = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    for (const text of await article.locator("p, li, h1, h2, a, .article-source-by").all()) {
      const colour = await text.evaluate((el) => getComputedStyle(el).color);
      expect(contrast(colour, ground), await text.innerText()).toBeGreaterThanOrEqual(7);
    }
  });
});
