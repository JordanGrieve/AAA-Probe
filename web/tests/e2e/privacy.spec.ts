// The privacy page: who runs WCAG Checker and how to reach them, what is kept and for how long,
// who else handles it, and people's rights. Linked from every page's footer.
import { expect, test } from "@playwright/test";
import { LIMIT_COUNTS_KEPT_DAYS, PRIVACY_CONTACT, REPORT_KEPT_DAYS } from "../../src/lib/privacy";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

test("is linked from the footer, and says who runs the site and how to reach them", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Privacy");
  const article = page.locator("article");
  await expect(article.getByRole("heading", { level: 2 })).toHaveText([
    "Who runs WCAG Checker",
    "In short",
    "Scanning a page",
    "Who else handles it",
    "Why it is used",
    "Your rights",
  ]);
  await expect(page.getByRole("region", { name: "Who runs WCAG Checker" })).toContainText("Jordan Grieve");
  // Every way to write in is the same address.
  const mail = article.locator('a[href^="mailto:"]');
  expect(await mail.count()).toBeGreaterThan(1);
  for (const link of await mail.all()) {
    await expect(link).toHaveAttribute("href", `mailto:${PRIVACY_CONTACT}`);
  }
  await expect(article).toContainText(/Last updated \d{1,2} [A-Z][a-z]+ \d{4}\./);
});

test("says what a scan keeps and for how long, as the scanner does", async ({ page }) => {
  await page.goto("/privacy/");
  const scanning = page.getByRole("region", { name: "Scanning a page" });
  await expect(scanning).toContainText(`deleted after ${REPORT_KEPT_DAYS} days`);
  await expect(scanning).toContainText(`deleted once they are ${LIMIT_COUNTS_KEPT_DAYS} days old`);
  await expect(scanning).toContainText("not stored with the report");
  // No accounts, no analytics, no advertising.
  const short = page.getByRole("region", { name: "In short" });
  for (const words of ["No account", "no analytics", "no advertising"]) {
    await expect(short).toContainText(words);
  }
});

test("names everyone else who handles it, with their own notices, and where to complain", async ({ page }) => {
  await page.goto("/privacy/");
  const others = page.getByRole("region", { name: "Who else handles it" });
  for (const name of ["Vercel", "Google Cloud", "Neon", "Cloudflare Turnstile"]) {
    await expect(others).toContainText(name);
  }
  expect(
    await others
      .getByRole("link")
      .evaluateAll((links) => links.map((a) => new URL((a as HTMLAnchorElement).href).hostname)),
  ).toEqual(["vercel.com", "cloud.google.com", "www.databricks.com", "www.cloudflare.com"]);
  const rights = page.getByRole("region", { name: "Your rights" });
  await expect(rights.getByRole("link", { name: /Information Commissioner/ })).toHaveAttribute(
    "href",
    "https://ico.org.uk/make-a-complaint/",
  );
});

test("gives no verdict and no percentage, and its text keeps 7:1", async ({ page }) => {
  await page.goto("/privacy/");
  const article = page.locator("article");
  expect(bannedWordsIn(await article.innerText(), true)).toEqual([]);
  const ground = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  for (const text of await article.locator("p, li, h1, h2, a").all()) {
    const colour = await text.evaluate((el) => getComputedStyle(el).color);
    expect(contrast(colour, ground), await text.innerText()).toBeGreaterThanOrEqual(7);
  }
});
