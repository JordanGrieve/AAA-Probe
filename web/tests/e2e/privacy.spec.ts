// The privacy page: who runs WCAG Checker and how to reach them, what is kept and for how long,
// who else handles it, and people's rights. Linked from every page's footer.
import { expect, test } from "@playwright/test";
import { LIMIT_COUNTS_KEPT_DAYS, LOGS_KEPT_DAYS, PRIVACY_CONTACT, REPORT_KEPT_DAYS } from "../../src/lib/privacy";
import { contrast } from "../contrast";
import { textColours } from "../ground";
import { bannedWordsIn } from "../wording";

test("is linked from the footer, and says who runs the site and how to reach them", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Privacy" }).click();
  await expect(page).toHaveURL(/\/privacy\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `Privacy: your scan is kept for ${REPORT_KEPT_DAYS} days, then deleted`,
  );
  const article = page.locator("article");
  await expect(article.getByRole("heading", { level: 2 })).toHaveText([
    "How long each thing is kept",
    "When you scan a page",
    "Who else handles it",
    "Your rights",
    "Ask for your information, or have it deleted",
  ]);
  await expect(page.getByRole("region", { name: "Your rights" })).toContainText("is run by Jordan Grieve");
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
  // Each thing kept, and the days beside it.
  const kept = page.getByRole("region", { name: "How long each thing is kept" }).getByRole("listitem");
  for (const [what, days] of [
    ["Your name and email", "Never"],
    ["Your IP address, for the scan limits", `${LIMIT_COUNTS_KEPT_DAYS} days`],
    ["The report and its screenshots", `${REPORT_KEPT_DAYS} days`],
    ["The scanner’s logs", `${LOGS_KEPT_DAYS} days`],
  ] as const) {
    const row = kept.filter({ has: page.getByRole("heading", { name: what, exact: true }) });
    await expect(row.locator(".kept-days"), what).toHaveText(days);
  }
  // Each bar is as long as its days are of the longest; what is never kept has none.
  const lengths = await kept.evaluateAll((rows) =>
    rows.map((row) => {
      const fill = row.querySelector(".kept-fill");
      return fill === null ? 0 : fill.getBoundingClientRect().width / fill.parentElement!.clientWidth;
    }),
  );
  const longest = Math.max(LIMIT_COUNTS_KEPT_DAYS, REPORT_KEPT_DAYS, LOGS_KEPT_DAYS);
  expect(lengths).toHaveLength(4);
  expect(lengths[0]).toBe(0);
  expect(lengths[1]).toBeCloseTo(LIMIT_COUNTS_KEPT_DAYS / longest, 2);
  expect(lengths[2]).toBeCloseTo(REPORT_KEPT_DAYS / longest, 2);
  expect(lengths[3]).toBeCloseTo(LOGS_KEPT_DAYS / longest, 2);
  await expect(kept.filter({ hasText: "Your IP address" })).toContainText("Not stored with the report");
  // No accounts, no analytics, no advertising.
  await expect(kept.first()).toContainText("no account");
  const scanning = page.getByRole("region", { name: "When you scan a page" });
  for (const words of ["no analytics", "no advertising", "no cookies of its own"]) {
    await expect(scanning).toContainText(words);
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
  const texts = await textColours(page, "article :is(p, li, h1, h2, h3, a)");
  expect(texts.length).toBeGreaterThan(30);
  for (const { text, colour, ground } of texts) expect(contrast(colour, ground), text).toBeGreaterThanOrEqual(7);
});
