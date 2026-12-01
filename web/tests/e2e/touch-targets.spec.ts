// On a phone every control is 52px or more each way (--target in tokens.css), and a link in a
// sentence, which can't be that tall without moving its lines, reaches past its words instead.
import { expect, test, type Page } from "@playwright/test";

const PAGES = ["/", "/example/audit/?tab=failed", "/example/fix-groups/", "/accessibility-overlays/", "/privacy/"];

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

/** Every visible control drawn as one (buttons, disclosures, fields, links with a class), and its size. */
function controls(page: Page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("button, summary, select, input:not([type=hidden]), a[class]")]
      .filter((el) => el.getClientRects().length > 0 && !el.closest("[hidden], .visually-hidden"))
      .filter((el) => !el.matches(".skip-link:not(:focus)"))
      .map((el) => {
        const { width, height } = el.getBoundingClientRect();
        return { name: (el.textContent ?? "").trim().slice(0, 40) || el.outerHTML.slice(0, 60), width, height };
      }),
  );
}

for (const path of PAGES) {
  test(`every control on ${path} is at least 52px each way`, async ({ page }) => {
    await page.goto(path);
    for (const c of await controls(page)) {
      expect(c.height, c.name).toBeGreaterThanOrEqual(51.5);
      expect(c.width, c.name).toBeGreaterThanOrEqual(51.5);
    }
  });
}

test("a finding's own page: Back, Show code and Copy CSS are 52px tall", async ({ page }) => {
  await page.goto("/example/audit/?tab=failed");
  await page.locator("a.finding-row").first().click();
  const detail = page.locator("section.detail");
  await expect(detail).toBeVisible();
  for (const c of await controls(page)) expect(c.height, c.name).toBeGreaterThanOrEqual(51.5);
});

/** How tall each link in a sentence on the page can be tapped, through the middle of its first line of words. */
function linkReaches(page: Page, selector = "a:not([class])") {
  return page.evaluate(
    (s) =>
      [...document.querySelectorAll<HTMLAnchorElement>(s)]
        // Not the ones in a report tab that isn't showing: its panel is kept, but invisible.
        .filter((a) => a.getClientRects().length > 0 && !a.closest("[hidden], .visually-hidden"))
        .filter((a) => getComputedStyle(a).visibility === "visible")
        .map((a) => {
          a.scrollIntoView({ block: "center" });
          const text = a.getClientRects()[0]!;
          const x = text.left + text.width / 2;
          const lands = (y: number) => {
            const hit = document.elementFromPoint(x, y);
            return hit !== null && (hit === a || a.contains(hit));
          };
          let top = text.top + text.height / 2;
          while (lands(top - 1)) top--;
          let bottom = text.top + text.height / 2;
          while (lands(bottom + 1)) bottom++;
          return { name: (a.textContent ?? "").trim().slice(0, 40), reach: bottom - top + 1 };
        }),
    selector,
  );
}

// The report's Overview tab has links in smaller text, under its charts.
for (const path of ["/", "/accessibility-overlays/", "/privacy/", "/example/audit/"]) {
  test(`every link in a sentence on ${path} can be tapped at least 44px tall`, async ({ page }) => {
    await page.goto(path);
    const links = await linkReaches(page);
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) expect(link.reach, link.name).toBeGreaterThanOrEqual(44);
  });
}

test("a link in a sentence can be tapped at least 44px tall at every text size", async ({ page }) => {
  await page.goto("/privacy/");
  const sentence = page.locator("main p", { has: page.locator("a:not([class])") }).first();
  for (const size of ["--text-2xs", "--text-xs", "--text-sm", "--text-md", "--text-lg", "--text-xl"]) {
    await sentence.evaluate((p, s) => p.style.setProperty("font-size", `var(${s})`), size);
    const reaches = await linkReaches(page, "main p[style] a:not([class])");
    expect(reaches.length).toBeGreaterThan(0);
    for (const link of reaches) expect(link.reach, `${link.name} at ${size}`).toBeGreaterThanOrEqual(44);
  }
});

test("a link in a sentence loses its reach under keyboard focus, so its ring still hugs its words", async ({
  page,
}) => {
  await page.goto("/privacy/");
  const link = page.locator("main p a:not([class])").first();
  await page.keyboard.press("Tab");
  await link.focus();
  expect(await link.evaluate((a) => getComputedStyle(a).paddingTop)).toBe("0px");
});
