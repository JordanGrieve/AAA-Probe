// Every control is 44px or more each way on a desktop, and 52px on a phone (--target in
// tokens.css). A link standing on its own (in a list, beside a tag) is a control too. A link in a
// sentence, which can't be that tall without moving its lines, reaches past its words instead on
// a phone, and on a desktop is left at its words' height (2.5.5's exception for a link in a sentence).
import { expect, test, type Page } from "@playwright/test";
import { openEverything } from "../pages";
import { PHONE, SIZES, expectControlsAtLeast } from "../targets";

/** Every page, and each report view with controls of its own, in an example that has them. */
const PAGES = [
  "/",
  "/example/",
  "/example/audit/",
  "/example/audit/?tab=fix-first",
  "/example/audit/?tab=failed",
  "/example/audit/?tab=not-tested",
  "/example/audit/?tab=coverage",
  "/example/keyboard/?tab=keyboard",
  "/example/reflow/?tab=reflow",
  "/example/structure/?tab=structure",
  "/example/alt/?tab=needs-human",
  "/example/fix-groups/",
  "/accessibility-overlays/",
  "/words/",
  "/privacy/",
  // The scan pages, in the build without the hosted scan: what they say instead, and its links.
  "/scan/",
  "/r/",
  "/no-such-page/",
];

// The links in a sentence, further down, are measured on a phone, where they reach past their words.
test.use(PHONE);

for (const { device, viewport, hasTouch, min } of SIZES) {
  test.describe(`on a ${device}`, () => {
    test.use({ viewport, hasTouch });

    for (const path of PAGES) {
      test(`every control on ${path} is at least ${min}px each way`, async ({ page }) => {
        await page.goto(path);
        // A report's view named in the address (?tab=…) shows once React has drawn it.
        await expect(page.locator("html")).not.toHaveAttribute("data-view-pending");
        // What is shut is measured too: the filters, and every finding and criterion.
        await openEverything(page);
        if (path.endsWith("?tab=failed")) await expect(page.getByRole("combobox")).toHaveCount(3);
        await expectControlsAtLeast(page, min);
      });
    }

    test(`a finding's own page: Back, Show code and Copy CSS are ${min}px tall`, async ({ page }) => {
      await page.goto("/example/audit/?tab=failed");
      await page
        .getByRole("link", { name: /^See the whole finding/ })
        .first()
        .click();
      const detail = page.locator("section.detail");
      await expect(detail).toBeVisible();
      for (const control of [
        detail.getByRole("link", { name: /^Back to/ }),
        detail.locator("summary", { hasText: "Show code" }),
        detail.getByRole("button", { name: /^Copy CSS/ }).first(),
      ]) {
        expect((await control.boundingBox())!.height).toBeGreaterThanOrEqual(min - 0.5);
      }
      await expectControlsAtLeast(page, min);
    });
  });
}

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

// The overlays page has no link in a sentence.
for (const path of ["/", "/privacy/", "/example/audit/"]) {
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
