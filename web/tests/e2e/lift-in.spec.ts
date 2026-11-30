// Parts of the landing page lift a little way up into place, fading in, the first time each
// scrolls into view (components/LiftIn.tsx). Never at the cost of reading them: what is in view
// as the page opens, printed, with reduced motion (2.3.3) or without JavaScript, everything
// shows as it is; and nothing focused or linked to is left under the header (2.4.11, 2.4.12).
import { expect, test, type Locator, type Page } from "@playwright/test";

const opacity = (part: Locator) => part.evaluate((el) => getComputedStyle(el).opacity);
const lifted = (part: Locator) => part.evaluate((el) => getComputedStyle(el).translate);

/** Opens the landing page and waits for its scripts to start (the header measures itself first). */
async function open(page: Page, height = 800) {
  await page.setViewportSize({ width: 1280, height });
  await page.goto("/");
  await expect
    .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--header-now")))
    .not.toBe("");
}

test.describe("with motion", () => {
  test.use({ reducedMotion: "no-preference" });

  test("a part below the window waits, then lifts into place as it comes into view", async ({ page }) => {
    await open(page);
    const card = page.locator(".way").first();
    await expect(card).toHaveAttribute("data-lift-state", "waiting");
    expect(await opacity(card)).toBe("0");
    expect(await lifted(card)).not.toBe("none");

    // Down the page a little at a time, as a person scrolls, until it has come up into view.
    while ((await card.evaluate((el) => el.getBoundingClientRect().top)) >= 800) {
      await page.mouse.wheel(0, 200);
      await page.waitForFunction(() => new Promise((done) => requestAnimationFrame(() => done(true))));
    }
    await expect(card).toHaveAttribute("data-lift-state", "lifting");
    await expect.poll(() => opacity(card)).toBe("1");
    await expect.poll(() => lifted(card)).toBe("none");
  });

  test("what is in view as the page opens is never hidden", async ({ page }) => {
    // Tall enough that the first section under the hero is in view.
    await open(page, 1600);
    await expect(page.locator('[data-lift-state="waiting"]').first()).toBeAttached();
    const inView = await page
      .locator("[data-lift]")
      .evaluateAll((parts) =>
        parts
          .filter((el) => el.getBoundingClientRect().top < window.innerHeight)
          .map((el) => el.getAttribute("data-lift-state")),
      );
    expect(inView.length).toBeGreaterThan(0);
    expect(inView.filter((state) => state !== null)).toEqual([]);
  });

  test("prints every part, even one that hasn't come into view", async ({ page }) => {
    await open(page);
    const card = page.locator(".way").first();
    await expect(card).toHaveAttribute("data-lift-state", "waiting");
    await page.emulateMedia({ media: "print" });
    expect(await opacity(card)).toBe("1");
    expect(await lifted(card)).toBe("none");
  });

  test("a part focused from below it shows at once, clear of the header (2.4.11)", async ({ page }) => {
    await open(page);
    // To the foot of the page in one jump, past the cards: they never came into view.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const card = page.locator(".way").first();
    await expect(card).toHaveAttribute("data-lift-state", "waiting");
    const link = card.getByRole("link").first();
    // In its place the moment it takes focus, before the browser scrolls to it: scrolled to while
    // still lowered, it would rise after.
    const waitingOnFocus = await link.evaluate((el) => {
      (el as HTMLElement).focus();
      return el.closest("[data-lift]")!.hasAttribute("data-lift-state");
    });
    expect(waitingOnFocus).toBe(false);
    expect(await opacity(card)).toBe("1");
    expect(await lifted(card)).toBe("none");
    // Focusing it scrolls the page up to it: the header comes back, and the link is below it.
    const header = page.locator(".site-header");
    await expect.poll(() => header.evaluate((h) => h.getBoundingClientRect().top)).toBe(0);
    const edge = await header.evaluate((h) => h.getBoundingClientRect().bottom);
    expect(await link.evaluate((el) => el.getBoundingClientRect().top)).toBeGreaterThanOrEqual(edge);
  });

  test("a link to a place further down shows the parts at once, so it lands exactly", async ({ page }) => {
    // footer.spec.ts checks where each heading lands; this checks it lands on a part that waited.
    await open(page);
    const head = page.locator("[data-lift]", { has: page.locator("#limits-heading") });
    await expect(head).toHaveAttribute("data-lift-state", "waiting");
    await page
      .getByRole("navigation", { name: "Footer" })
      .getByRole("link", { name: "What it can’t tell you" })
      .click();
    await expect(head).not.toHaveAttribute("data-lift-state");
    expect(await lifted(head)).toBe("none");
    // Where it was scrolled to, not a lift's distance above: the header's padding and 20px.
    await expect
      .poll(() =>
        page.evaluate(() => {
          const top = document.querySelector("#limits-heading")!.getBoundingClientRect().top;
          return Math.round(top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop));
        }),
      )
      .toBe(20);
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing waits or moves (2.3.3)", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-lift]").count()).toBeGreaterThan(3);
    await expect(page.locator("[data-lift-state]")).toHaveCount(0);
    const card = page.locator(".way").first();
    expect(await opacity(card)).toBe("1");
    expect(await lifted(card)).toBe("none");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("everything shows as it is", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const parts = page.locator("[data-lift]");
    expect(await parts.count()).toBeGreaterThan(3);
    for (const part of await parts.all()) {
      expect(await opacity(part)).toBe("1");
    }
  });
});
