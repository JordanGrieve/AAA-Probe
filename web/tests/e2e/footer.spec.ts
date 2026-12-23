// The site's footer: what Probe is, its links in two groups, the notice and the privacy promise.
// The build these tests run on has no hosted scan, so there is no "Scan a page" link.
import { expect, test } from "@playwright/test";

test("says what WCAG Checker is, with its links in two groups, the notice and the privacy promise", async ({
  page,
}) => {
  await page.goto("/example/");
  const footer = page.getByRole("contentinfo");
  await expect(footer.locator(".footer-blurb")).toContainText("Measures a page against WCAG 2.2");
  const nav = footer.getByRole("navigation", { name: "Footer" });
  for (const name of ["Use WCAG Checker", "About"]) {
    await expect(nav.getByRole("heading", { level: 2, name, exact: true })).toBeVisible();
  }
  // Plain headings here: the buttons are a phone's.
  await expect(nav.getByRole("button")).toHaveCount(0);
  await expect(nav.getByRole("list", { name: "Use WCAG Checker" }).getByRole("link")).toHaveText(["Example report"]);
  await expect(nav.getByRole("list", { name: "About" }).getByRole("link")).toHaveText([
    "What a report tells you",
    "What a person checks",
    "Questions",
    "Why not an overlay",
    "Words we use",
    "Privacy",
    "Accessibility statement",
  ]);
  await expect(footer.locator(".footer-notice")).toHaveText(
    "An automated scan can't show a page is accessible. It shows what was measured.",
  );
  await expect(footer).toContainText("the prompt for your agent is made here in your browser");
});

test("crossing to a phone's width and back never hides what has focus", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto("/");
  const nav = page.getByRole("navigation", { name: "Footer" });
  const privacy = nav.getByRole("link", { name: "Privacy" });
  await privacy.focus();
  await page.setViewportSize({ width: 390, height: 800 });
  await expect(privacy).toBeVisible();
  await expect(privacy).toBeFocused();
  await expect(nav.getByRole("button", { name: "About", exact: true })).toHaveAttribute("aria-expanded", "true");

  await nav.getByRole("button", { name: "Use WCAG Checker" }).focus();
  await page.setViewportSize({ width: 1280, height: 800 });
  await expect(nav.getByRole("link", { name: "Example report" })).toBeFocused();
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("folds each group of links behind its title", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Footer" });
    const about = nav.getByRole("button", { name: "About", exact: true });
    await expect(nav.getByRole("heading", { level: 2, name: "About", exact: true })).toBeVisible();
    await expect(nav.getByRole("button")).toHaveCount(2);
    await expect(nav.getByRole("link")).toHaveCount(0);

    await about.focus();
    await page.keyboard.press("Enter");
    await expect(about).toHaveAttribute("aria-expanded", "true");
    await expect(about).toBeFocused();
    // Only its own group: the other stays shut.
    await expect(nav.getByRole("link")).toHaveCount(7);
    await page.keyboard.press("Tab");
    const first = nav.getByRole("link", { name: "What a report tells you" });
    await expect(first).toBeFocused();
    // Its ring (3px, after a 2px gap) is whole: the list clips what is outside it as it slides.
    const list = nav.getByRole("list", { name: "About" });
    expect((await first.boundingBox())!.y - (await list.boundingBox())!.y).toBeGreaterThanOrEqual(5);

    await about.click();
    await expect(about).toHaveAttribute("aria-expanded", "false");
    await expect(nav.getByRole("link")).toHaveCount(0);
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });

    test("shows every link, with nothing to press", async ({ page }) => {
      await page.goto("/");
      const nav = page.getByRole("navigation", { name: "Footer" });
      await expect(nav.getByRole("link")).toHaveCount(8);
      await expect(nav.getByRole("button")).toHaveCount(0);
    });
  });
});

test("links to places that are there, each a target at least 44px tall", async ({ page }) => {
  await page.goto("/");
  const links = page.getByRole("navigation", { name: "Footer" }).getByRole("link");
  for (const link of await links.all()) {
    expect((await link.boundingBox())!.height, await link.innerText()).toBeGreaterThanOrEqual(44);
    const href = (await link.getAttribute("href"))!;
    const [path, fragment] = href.split("#");
    if (fragment !== undefined) {
      expect(path, href).toBe("/");
      await expect(page.locator(`[id="${fragment}"]`), href).toHaveCount(1);
    }
  }
  await links.filter({ hasText: "Questions" }).click();
  await expect(page.locator("#faq-heading")).toBeInViewport();
  await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Example report" }).click();
  await expect(page).toHaveURL(/\/example\/$/);
});

test("stacks its two parts on a narrow window without sideways scrolling", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  await page.goto("/");
  const about = (await page.locator(".footer-about").boundingBox())!;
  const groups = (await page.locator(".footer-groups").boundingBox())!;
  expect(groups.y).toBeGreaterThanOrEqual(about.y + about.height);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

test("its links to the home page's sections land with 20px more room above the heading", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  for (const [name, target] of [
    ["What a report tells you", "#how-it-works"],
    ["What a person checks", "#limits-heading"],
    ["Questions", "#faq-heading"],
  ] as const) {
    await page.goto("/");
    await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`${target}$`));
    // Under the header's padding (its visible height and 16px), plus 20px of its own.
    await expect
      .poll(async () =>
        page.evaluate((selector) => {
          const top = document.querySelector(selector)!.getBoundingClientRect().top;
          const padding = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop);
          return Math.round(top - padding);
        }, target),
      )
      .toBe(20);
  }
});

test("marks the link to the page you are on (2.4.8)", async ({ page }) => {
  for (const [path, name] of [
    ["/privacy/", "Privacy"],
    ["/accessibility/", "Accessibility statement"],
    ["/words/", "Words we use"],
    ["/accessibility-overlays/", "Why not an overlay"],
  ] as const) {
    await page.goto(path);
    const current = page.getByRole("navigation", { name: "Footer" }).locator("[aria-current]");
    await expect(current).toHaveText([name]);
    await expect(current).toHaveAttribute("aria-current", "page");
  }
});
