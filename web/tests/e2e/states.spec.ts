// How controls look in their states, on the built site: a state that thickens an edge moves
// nothing, a pressed button looks pressed, the focus ring survives the copied state, the skip
// link's landing point without JavaScript shows, text wraps at word ends, and forced-colours mode
// keeps the current tab, the stat cards' keys, the bars' fills, the coverage's parts and keys,
// the menu's icon and the notice's "i" visible.
import { expect, test, type Locator } from "@playwright/test";
import { groundOf, inkIn, inkOf } from "../pixels";

/** Where an element's text is drawn, in the window. */
async function textBox(locator: Locator): Promise<{ x: number; y: number; width: number; height: number }> {
  return locator.evaluate((element) => {
    const range = document.createRange();
    range.selectNodeContents(element);
    const { x, y, width, height } = range.getBoundingClientRect();
    return { x, y, width, height };
  });
}

/**
 * Where `measured`'s text starts with and without `change` applied to `target`: the two must
 * match. (Its width may change.)
 */
async function expectNoShift(measured: Locator, target: Locator, change: (element: Element) => void) {
  const before = await textBox(measured);
  await target.evaluate(change);
  const after = await textBox(measured);
  expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y });
}

test.describe("a state that thickens an edge moves nothing", () => {
  test("the scan box with an address to change, and a switched-off button", async ({ page }) => {
    await page.goto("/");
    const box = page.getByRole("form", { name: "Scan a page" });
    await expectNoShift(box.getByRole("button", { name: "Scan" }), box.locator(".scan-row"), (el) =>
      el.classList.add("scan-row-invalid"),
    );
    // This build has no hosted scan, so the button is switched off: switched on, nothing moves.
    const scan = box.getByRole("button", { name: "Scan" });
    await expect(scan).toBeDisabled();
    await expectNoShift(scan, scan, (el) => el.removeAttribute("disabled"));
  });
});

test("a pressed button looks pressed, the default and the primary", async ({ page }) => {
  /**
   * The background while the pointer is over the button, and while it is held down on it. The
   * pointer is let go away from it, so the press is never a click: a link pressed here isn't
   * followed, and its navigation can't cut off the test's next page.goto (it did from Next 16.5,
   * where the 404 page's link loads a new document rather than changing page in place).
   */
  async function hoverAndPressed(button: Locator): Promise<[string, string]> {
    await button.hover();
    const hover = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.mouse.down();
    const pressed = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.mouse.move(0, 0);
    await page.mouse.up();
    return [hover, pressed];
  }
  await page.goto("/no-such-page/");
  const [primaryHover, primaryPressed] = await hoverAndPressed(page.getByRole("link", { name: "Go to the home page" }));
  expect(primaryPressed).not.toBe(primaryHover);

  await page.goto("/example/audit/");
  const [hover, pressed] = await hoverAndPressed(page.getByRole("button", { name: "Copy link" }));
  expect(pressed).not.toBe(hover);
});

test("Copy link keeps the focus ring's white gap once copied", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/example/audit/");
  await page.getByRole("button", { name: "Copy link" }).focus();
  await page.keyboard.press("Enter");
  const copied = page.getByRole("button", { name: "Copied", exact: true });
  await expect(copied).toHaveText("Copied");
  await expect(copied).toBeFocused();
  const shadow = await copied.evaluate((el) => getComputedStyle(el).boxShadow);
  // The accent edge drawn inside, and the white gap outside it, under the ring.
  expect(shadow).toContain("rgb(55, 48, 163) 0px 0px 0px 1px inset");
  expect(shadow).toContain("rgb(255, 255, 255) 0px 0px 0px 2px");
});

// With JavaScript the skip link lands on the page's heading: skip-link.spec.ts.
test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the skip link lands on the main content with a ring that shows", async ({ page }) => {
    await page.goto("/example/audit/");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Skip to main content" })).toBeFocused();
    await page.keyboard.press("Enter");
    const main = page.getByRole("main");
    await expect(main).toBeFocused();
    const ring = await main.evaluate((el) => {
      const style = getComputedStyle(el);
      return {
        style: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
        offset: parseFloat(style.outlineOffset),
      };
    });
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThan(0);
    // Drawn inside main's edge: outside, it would be past the window's sides and under the header.
    expect(ring.offset).toBeLessThanOrEqual(-ring.width);
  });
});

test("text breaks between words; only addresses, selectors and code break anywhere", async ({ page }) => {
  await page.goto("/example/audit/?tab=failed");
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowWrap)).toBe("break-word");
  await page.emulateMedia({ media: "print" });
  for (const selector of [".selector", ".url"]) {
    expect(
      await page
        .locator(selector)
        .first()
        .evaluate((el) => getComputedStyle(el).overflowWrap),
      selector,
    ).toBe("anywhere");
  }
});

test("the font named first is one the site has: no Inter, which nothing loads", async ({ page }) => {
  await page.goto("/");
  const family = await page.evaluate(() => getComputedStyle(document.body).fontFamily);
  expect(family).not.toMatch(/Inter/);
  expect(family).toMatch(/^"Segoe UI"/);
});

test.describe("forced colours (Windows high contrast)", () => {
  test.use({ colorScheme: "light" });

  test("the tab bar keeps its edges, only the current tab is filled, and the stat cards keep their keys", async ({
    page,
  }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/example/audit/");
    const ground = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const nav = page.getByRole("navigation", { name: "In this report" });
    const look = (el: Element) => getComputedStyle(el).backgroundColor;
    expect(await nav.getByRole("link", { name: "Overview" }).evaluate(look)).not.toBe(ground);
    expect(await nav.getByRole("link", { name: /^Coverage/ }).evaluate(look)).toMatch(/, 0\)$/);
    const edges = await nav.evaluate((el) => {
      const style = getComputedStyle(el);
      return [style.borderTopStyle, style.borderTopColor, style.borderBottomStyle, style.borderBottomColor];
    });
    expect([edges[0], edges[2]]).toEqual(["solid", "solid"]);
    expect(edges[1]).not.toBe(ground);
    expect(edges[3]).not.toBe(ground);

    for (const key of await page.locator(".stat-card .key-sample").all()) {
      const look = await key.evaluate((el) => {
        const style = getComputedStyle(el);
        return { fill: style.backgroundColor, edge: style.borderTopStyle };
      });
      // A key shows as a fill or an edge, not as nothing on the ground.
      expect(look.fill !== ground || look.edge !== "none", JSON.stringify(look)).toBe(true);
    }
  });
});

// Forced colours drop every background colour, and Chrome picks a light or a dark theme from the
// colour scheme asked for, so each of these runs in both. What was a fill, a key or an icon must
// still be drawn, at least 3:1 against the ground (tests/pixels.ts), and the coverage's three
// kinds must still differ by more than colour: solid, striped and empty.
for (const scheme of ["light", "dark"] as const) {
  test.describe(`forced colours, ${scheme} theme: fills, keys and icons are still drawn`, () => {
    test.use({ colorScheme: scheme });
    test.beforeEach(async ({ page }) => {
      await page.emulateMedia({ forcedColors: "active" });
    });

    test("a bar's fill shows along its track", async ({ page }) => {
      await page.goto("/example/audit/");
      const ground = await groundOf(page);
      const levels = page.getByTestId("chart-levels");
      // Level AA has the most failures, so its fill runs the whole track.
      const fill = levels
        .getByRole("listitem")
        .filter({ has: page.getByText("Level AA", { exact: true }) })
        .locator("[aria-hidden='true'] > *");
      expect(await inkOf(fill, ground)).toBeGreaterThan(0.9);
    });

    test("the coverage bar and its keys stay solid, striped and empty, on the landing page", async ({ page }) => {
      await page.goto("/");
      const ground = await groundOf(page);
      const bar = page.getByTestId("coverage-bar");
      await expectSolidStripedEmpty({
        // Inside each part, past the line between parts and the bar's edge.
        checked: await inkOf(bar.locator("[data-key='checked']"), ground, 3),
        partly: await inkOf(bar.locator("[data-key='partly-checked']"), ground, 3),
        not: await inkOf(bar.locator("[data-key='not-checked']"), ground, 3),
      });

      const limits = page.getByRole("region", { name: "What it can’t tell you" });
      const key = (name: string) =>
        limits
          .getByRole("listitem")
          .filter({ has: page.getByText(name, { exact: true }) })
          .locator("[aria-hidden='true']");
      await expectSolidStripedEmpty({
        checked: await inkOf(key("Checked"), ground, 2),
        partly: await inkOf(key("Partly checked"), ground, 2),
        not: await inkOf(key("Not checked"), ground, 2),
      });
      // The empty key still has its edge.
      expect(await inkOf(key("Not checked"), ground)).toBeGreaterThan(0.15);
    });

    test("the coverage bar and its keys stay solid, striped and empty, in a report", async ({ page }) => {
      await page.goto("/example/audit/?tab=coverage");
      const ground = await groundOf(page);
      const bar = page.getByTestId("coverage-bar");
      await expectSolidStripedEmpty({
        checked: await inkOf(bar.locator("[data-key='checked']"), ground, 3),
        partly: await inkOf(bar.locator("[data-key='partly-checked']"), ground, 3),
        not: await inkOf(bar.locator("[data-key='not-checked']"), ground, 3),
      });
      const keys = page.getByTestId("coverage-counts").locator("[aria-hidden='true']");
      await expect(keys).toHaveCount(3);
      await expectSolidStripedEmpty({
        checked: await inkOf(keys.nth(0), ground, 2),
        partly: await inkOf(keys.nth(1), ground, 2),
        not: await inkOf(keys.nth(2), ground, 2),
      });
    });

    test("the Menu button's icon shows, shut and open", async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 800 });
      await page.goto("/");
      const ground = await groundOf(page);
      const menu = page.getByRole("navigation", { name: "Site" }).getByRole("button", { name: "Menu" });
      const icon = menu.locator("[aria-hidden='true']");
      // Its middle bar's box; the bars above and below it (or the cross) reach 7px past it.
      const around = async () => {
        const box = (await icon.boundingBox())!;
        return inkIn(page, { x: box.x, y: box.y - 7, width: box.width, height: box.height + 14 }, ground);
      };
      expect(await around()).toBeGreaterThan(0.15);
      await menu.click();
      await expect(menu).toHaveAttribute("aria-expanded", "true");
      expect(await around()).toBeGreaterThan(0.15);
    });

    test("the tab bar's triangles show, on a phone's button and a tablet's More, marked or not", async ({ page }) => {
      await page.goto("/example/audit/");
      const ground = await groundOf(page);
      for (const [width, path] of [
        [390, "/example/audit/"],
        [768, "/example/audit/"],
        [768, "/example/audit/?tab=keyboard"],
      ] as const) {
        await page.setViewportSize({ width, height: 800 });
        await page.goto(path);
        const button = page.getByRole("navigation", { name: "In this report" }).locator("button:visible");
        // Against what it is drawn on: the window's ground, or the highlight of a marked More.
        const behind = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
        const under = behind === "rgba(0, 0, 0, 0)" ? ground : behind;
        expect(await inkOf(button.locator("svg"), under), `${width} ${path}`).toBeGreaterThan(0.15);
        await button.click();
        await expect(button).toHaveAttribute("aria-expanded", "true");
        expect(await inkOf(button.locator("svg"), under), `${width} ${path} open`).toBeGreaterThan(0.15);
      }
    });

    test("the report's notice keeps its “i”", async ({ page }) => {
      await page.goto("/example/audit/");
      const ground = await groundOf(page);
      const notice = page.getByRole("main").getByText("An automated scan can't show a page is accessible.");
      expect(await inkOf(notice.locator("[aria-hidden='true']"), ground)).toBeGreaterThan(0.15);
    });
  });
}

/** Checked a solid fill, partly checked striped, not checked empty: told apart without colour. */
async function expectSolidStripedEmpty(ink: { checked: number; partly: number; not: number }) {
  const said = JSON.stringify(ink);
  expect(ink.checked, `checked is solid: ${said}`).toBeGreaterThan(0.9);
  expect(ink.partly, `partly checked is striped: ${said}`).toBeGreaterThan(0.25);
  expect(ink.partly, `partly checked is striped: ${said}`).toBeLessThan(0.75);
  expect(ink.not, `not checked is empty: ${said}`).toBeLessThan(0.1);
}
