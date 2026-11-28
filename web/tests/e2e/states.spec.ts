// How controls look in their states, on the built site: a state that thickens an edge moves
// nothing, a pressed button looks pressed, the focus ring survives the copied state, the skip
// link's landing point shows, text wraps at word ends, and forced-colours mode keeps the
// current tab and the stat cards' keys visible.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { fixtureBytes } from "../fixtures";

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
 * match. (Its width may change: the page list's current page is in heavier type.)
 */
async function expectNoShift(measured: Locator, target: Locator, change: (element: Element) => void) {
  const before = await textBox(measured);
  await target.evaluate(change);
  const after = await textBox(measured);
  expect({ x: after.x, y: after.y }).toEqual({ x: before.x, y: before.y });
}

async function openTwoReports(page: Page) {
  await page.goto("/view/");
  await page.getByLabel("Choose report files or a .zip").setInputFiles(
    ["audit.json", "audit.jpg", "reveal.json", "reveal.jpg"].map((name) => ({
      name,
      mimeType: name.endsWith(".json") ? "application/json" : "image/jpeg",
      buffer: Buffer.from(fixtureBytes(name)),
    })),
  );
  await expect(page.getByRole("navigation", { name: /Pages/ }).getByRole("button")).toHaveCount(2);
}

test.describe("a state that thickens an edge moves nothing", () => {
  test("the page list's current page", async ({ page }) => {
    await openTwoReports(page);
    const second = page.getByRole("navigation", { name: /Pages/ }).getByRole("button").nth(1);
    await expect(second).not.toHaveAttribute("aria-current");
    await expectNoShift(second, second, (el) => el.setAttribute("aria-current", "true"));
  });

  test("the drop zone while something is dragged over it", async ({ page }) => {
    await page.goto("/view/");
    await expectNoShift(page.locator(".drop-hint"), page.locator(".drop-zone"), (el) => el.classList.add("dragging"));
  });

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
  /** The background while the pointer is over the button, and while it is held down on it. */
  async function hoverAndPressed(button: Locator): Promise<[string, string]> {
    await button.hover();
    const hover = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
    await page.mouse.down();
    const pressed = await button.evaluate((el) => getComputedStyle(el).backgroundColor);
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
  await expect(copied).toBeFocused();
  const shadow = await copied.evaluate((el) => getComputedStyle(el).boxShadow);
  // The accent edge drawn inside, and the white gap outside it, under the ring.
  expect(shadow).toContain("rgb(55, 48, 163) 0px 0px 0px 1px inset");
  expect(shadow).toContain("rgb(255, 255, 255) 0px 0px 0px 2px");
});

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

  test("only the current tab has a line under it, and the stat cards keep their keys", async ({ page }) => {
    await page.emulateMedia({ forcedColors: "active" });
    await page.goto("/example/audit/");
    const ground = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    const nav = page.getByRole("navigation", { name: "In this report" });
    const current = await nav
      .getByRole("link", { name: "Overview" })
      .evaluate((el) => getComputedStyle(el).borderBottomColor);
    const other = await nav
      .getByRole("link", { name: /^Coverage/ })
      .evaluate((el) => getComputedStyle(el).borderBottomColor);
    expect(other).toBe(ground);
    expect(current).not.toBe(ground);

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
