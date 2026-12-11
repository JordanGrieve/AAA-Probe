// How controls look in their states, on the built site: a state that thickens an edge moves
// nothing, a pressed button looks pressed, the focus ring survives the copied state, the skip
// link's landing point without JavaScript shows, text wraps at word ends, and forced-colours mode
// keeps the current tab, the overview's squares and grid, the coverage's tiles and keys, the
// accordion's plus, the privacy page's bars, the menu's icon and the notice's "i" visible.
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

  test("the tab bar keeps its edges, and only the current tab is filled", async ({ page }) => {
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

    test("a result's squares, and where the problems are, still show", async ({ page }) => {
      await page.goto("/example/audit/");
      const ground = await groundOf(page);
      const failed = page.getByRole("list", { name: "Counts" }).getByRole("listitem").first();
      expect(await inkOf(failed.locator(".count-square").first(), ground)).toBeGreaterThan(0.9);
      // What failed and what a person must check are both outlined, one of them dashed.
      const edges = await page
        .locator(".problem-grid .problem-part")
        .evaluateAll((all) => all.map((el) => getComputedStyle(el).borderTopStyle));
      expect(new Set(edges)).toEqual(new Set(["solid", "dashed"]));
      for (const key of await page.locator(".problem-swatch").all()) {
        expect(await inkOf(key, ground)).toBeGreaterThan(0.2);
      }
    });

    test("the privacy page's bars show, filled to their length", async ({ page }) => {
      await page.goto("/privacy/");
      const ground = await groundOf(page);
      const track = (what: string) => page.getByRole("listitem").filter({ hasText: what }).locator(".kept-track");
      expect(await inkOf(track("The report and its screenshots"), ground, 2)).toBeGreaterThan(0.9);
      expect(await inkOf(track("Your name and email"), ground, 2)).toBeLessThan(0.1);
    });

    test("the coverage tiles stay apart by shape, on the landing page", async ({ page }) => {
      await page.goto("/");
      const ground = await groundOf(page);
      const tile = (name: string) => page.getByRole("list", { name, exact: true }).getByRole("listitem").first();
      // Solid, with the number cut out of it; dashed; and plainly outlined.
      expect(await inkOf(tile("Checked"), ground, 3)).toBeGreaterThan(0.6);
      expect(await inkOf(tile("Only a person"), ground, 3)).toBeLessThan(0.4);
      const edge = (name: string) => tile(name).evaluate((el) => getComputedStyle(el).borderTopStyle);
      expect(await edge("Partly checked")).toBe("dashed");
      expect(await edge("Only a person")).toBe("solid");
    });

    test("the coverage keys stay solid, striped and empty, in a report", async ({ page }) => {
      await page.goto("/example/audit/?tab=coverage");
      const ground = await groundOf(page);
      const key = (criterion: string) => page.locator(`[data-criterion="${criterion}"] > [aria-hidden='true']`);
      await expectSolidStripedEmpty({
        checked: await inkOf(key("1.4.3"), ground, 3),
        partly: await inkOf(key("1.1.1"), ground, 3),
        not: await inkOf(key("1.2.1"), ground, 3),
      });
      // The empty key still has its edge.
      expect(await inkOf(key("1.2.1"), ground)).toBeGreaterThan(0.15);
    });

    test("an accordion's plus and minus show", async ({ page }) => {
      await page.goto("/");
      const ground = await groundOf(page);
      const faq = page.getByRole("region", { name: "Before you scan" });
      for (const button of await faq.getByRole("button").all()) {
        await button.scrollIntoViewIfNeeded();
        const box = (await button.boundingBox())!;
        // The sign is a rem square at the button's right, in its middle.
        const sign = { x: box.x + box.width - 16, y: box.y + box.height / 2 - 8, width: 16, height: 16 };
        expect(await inkIn(page, sign, ground)).toBeGreaterThan(0.08);
      }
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
