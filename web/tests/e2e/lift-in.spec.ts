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
    const card = page.locator(".result-row").first();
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
    const card = page.locator(".result-row").first();
    await expect(card).toHaveAttribute("data-lift-state", "waiting");
    await page.emulateMedia({ media: "print" });
    expect(await opacity(card)).toBe("1");
    expect(await lifted(card)).toBe("none");
  });

  test("a part focused from below it shows at once, clear of the header (2.4.11)", async ({ page }) => {
    await open(page);
    // To the foot of the page in one jump, past the results: they never came into view.
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const card = page.locator(".result-row").first();
    await expect(card).toHaveAttribute("data-lift-state", "waiting");
    const link = card.getByRole("link").first();
    // In its place the moment it takes focus, before the browser scrolls to it: scrolled to while
    // still lowered, it would rise after.
    const stateOnFocus = await link.evaluate((el) => {
      (el as HTMLElement).focus();
      return el.closest("[data-lift]")!.getAttribute("data-lift-state");
    });
    expect(stateOnFocus).toBe("shown");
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
    const head = page.locator("#limits-heading");
    await expect(head).toHaveAttribute("data-lift-state", "waiting");
    await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "What a person checks" }).click();
    await expect(head).toHaveAttribute("data-lift-state", "shown");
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

/** The animation a part is given as the page opens: "lift-in", or "none". */
const riseOf = (part: Locator) => part.evaluate((el) => getComputedStyle(el).animationName);

/** How far a heading is below the header's padding: 20px when a link has landed on it exactly. */
const belowPadding = (page: Page, selector: string) =>
  page.evaluate((s) => {
    const top = document.querySelector(s)!.getBoundingClientRect().top;
    return Math.round(top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop));
  }, selector);

test.describe("as a page opens", () => {
  test.use({ reducedMotion: "no-preference" });

  for (const path of [
    "/",
    "/accessibility-overlays/",
    "/privacy/",
    "/accessibility/",
    "/example/",
    "/example/audit/",
    "/no-such-page/",
  ]) {
    test(`${path}: what is in view rises into place, and ends in place`, async ({ page }) => {
      await page.setViewportSize({ width: 1280, height: 800 });
      await page.goto(path);
      const first = page.locator("[data-lift]").first();
      await expect(first).toBeInViewport();
      expect(await riseOf(first)).toBe("lift-in");
      await expect.poll(() => opacity(first)).toBe("1");
      await expect.poll(() => lifted(first)).toBe("none");
    });
  }

  test("opened at a place part-way down, nothing rises, so it lands exactly", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/#faq-heading");
    // Opened at the place, the browser scrolls before the header has measured itself, so it can
    // be a pixel out; a rise would leave it a whole lift (24px) out.
    await page.waitForTimeout(1200);
    const landed = await belowPadding(page, "#faq-heading");
    expect(landed).toBeGreaterThanOrEqual(18);
    expect(landed).toBeLessThanOrEqual(22);
    for (const part of await page.locator("[data-lift]").all()) {
      expect(await riseOf(part)).toBe("none");
    }
  });

  test("a link from another page to a place on this one lands exactly", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/accessibility-overlays/");
    await page.getByRole("navigation", { name: "Footer" }).getByRole("link", { name: "Questions" }).click();
    await expect(page).toHaveURL(/\/#faq-heading$/);
    await expect.poll(() => belowPadding(page, "#faq-heading")).toBe(20);
    // And it stays there: nothing rises after the jump.
    await page.waitForTimeout(1200);
    expect(await belowPadding(page, "#faq-heading")).toBe(20);
  });
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing waits or moves (2.3.3)", async ({ page }) => {
    await open(page);
    expect(await page.locator("[data-lift]").count()).toBeGreaterThan(3);
    await expect(page.locator("[data-lift-state]")).toHaveCount(0);
    expect(await riseOf(page.locator("[data-lift]").first())).toBe("none");
    const card = page.locator(".result-row").first();
    expect(await opacity(card)).toBe("1");
    expect(await lifted(card)).toBe("none");
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false, reducedMotion: "no-preference" });

  test("everything ends up shown as it is", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/");
    const parts = page.locator("[data-lift]");
    expect(await parts.count()).toBeGreaterThan(3);
    for (const part of await parts.all()) {
      await expect.poll(() => opacity(part)).toBe("1");
    }
  });
});
