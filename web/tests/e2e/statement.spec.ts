// The accessibility statement: how to get help, the target, what is done, what still isn't right
// and how it is tested. Linked from every page's footer.
import { expect, test } from "@playwright/test";
import { PRIVACY_CONTACT } from "../../src/lib/privacy";
import { bannedWordsIn } from "../wording";

test("is linked from the footer, and starts with how to get help", async ({ page }) => {
  await page.goto("/");
  await page
    .getByRole("navigation", { name: "Footer" })
    .getByRole("link", { name: "Accessibility statement", exact: true })
    .click();
  await expect(page).toHaveURL(/\/accessibility\/$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Accessibility statement");
  const article = page.locator("article");
  await expect(article.getByRole("heading", { level: 2 })).toHaveText([
    "If you need help right now",
    "Our standard",
    "What we’ve done",
    "What still isn’t right",
    "How we test",
    "Changing how the site looks",
    "About this statement",
    "Tell us if something isn’t working",
  ]);
  await expect(article).toContainText(/Prepared on \d{1,2} [A-Z][a-z]+ \d{4}\./);
  const mail = article.locator('a[href^="mailto:"]');
  await expect(mail).toHaveCount(2);
  for (const link of await mail.all()) await expect(link).toHaveAttribute("href", `mailto:${PRIVACY_CONTACT}`);
});

test("names its target without claiming to meet it, and says what isn't right or tested", async ({ page }) => {
  await page.goto("/accessibility/");
  await expect(page.getByRole("region", { name: "Our standard" })).toContainText(
    "That is our target, not a claim that we meet all of it.",
  );
  const gaps = page.getByRole("region", { name: "What still isn’t right" });
  for (const words of ["VoiceOver", "TalkBack", "Safari or Firefox", "independent audit", "Cloudflare", "Vercel"]) {
    await expect(gaps).toContainText(words);
  }
  expect(bannedWordsIn(await page.locator("article").innerText(), true)).toEqual([]);
});
