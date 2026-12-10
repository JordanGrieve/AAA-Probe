// The report's frame (design D2): the header band, the tab bar and the address that holds the
// tab, the band the same on every tab, the sticky tabs leaving focus in sight, the overview's
// sentence, on the built example reports with the engine's real reports. Reports changed by
// hand (no screenshot, a long address, nothing failed) are in report-variants.spec.ts.
import { expect, test, type Page } from "@playwright/test";
import { findingAnchor, findingKey } from "../../src/lib/finding-key";
import { fixtureJson } from "../fixtures";

const audit = fixtureJson("audit");
const nav = (page: Page) => page.getByRole("navigation", { name: "In this report" });
const band = (page: Page) => page.getByTestId("report-band");

test.describe("header band", () => {
  test("has one h1, the page's title, with where the report came from, its address, the scan's details and the notice", async ({
    page,
  }) => {
    await page.goto("/example/audit/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demo page");
    await expect(band(page).locator(".band-source")).toHaveText("Report · example");
    await expect(band(page).locator(".address-text")).toHaveText(audit.target.finalUrl);
    await expect(band(page).getByRole("list", { name: "How it was scanned" }).getByRole("listitem")).toHaveText([
      "28 November 2026, 14:12 UTC",
      audit.conditions.browser,
      "1280×720 CSS pixels",
      "Light scheme",
      `WCAG Checker ${audit.tool.version}`,
    ]);
    // The notice exactly, with its "i" drawn rather than written, and no box.
    const notice = band(page).locator(".report-notice");
    await expect(notice).toHaveText("An automated scan can't show a page is accessible. It shows what was measured.");
    await expect(notice.locator("svg.info-icon")).toHaveAttribute("aria-hidden", "true");
    expect(await notice.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    // The old "Scan report" title and "Report" eyebrow on the heading are gone.
    await expect(page.locator(".page-kicker")).toHaveCount(0);
  });

  test("shows the report's own screenshot, from the top, with a text alternative", async ({ page }) => {
    await page.goto("/example/audit/");
    const shot = band(page).locator(".band-shot img");
    await expect(shot).toBeVisible();
    await expect(shot).toHaveAttribute(
      "alt",
      "Screenshot of Demo page taken by the scan: the top of the page, as WCAG Checker saw it.",
    );
    expect(
      await shot.evaluate((img) => [getComputedStyle(img).objectFit, getComputedStyle(img).objectPosition]),
    ).toEqual(["cover", "50% 0%"]);
    await expect(band(page).locator(".shot-host")).toHaveText("audit.html");
    // The text and the screenshot side by side on a wide window.
    const text = await page.locator("#report-heading").boundingBox();
    const frame = await band(page).locator(".band-shot").boundingBox();
    expect(frame!.x).toBeGreaterThan(text!.x + text!.width);
  });

  test("offers no link to open a file: address (report-variants.spec.ts has web addresses)", async ({ page }) => {
    await page.goto("/example/audit/");
    await expect(band(page).getByRole("link", { name: /^Open/ })).toHaveCount(0);
  });

  test("stays the same, whole, on every tab and with a finding open", async ({ page }) => {
    await page.goto("/example/audit/");
    const first = (await band(page).boundingBox())!;

    const same = async (where: string) => {
      await expect(band(page).locator(".band-pills"), where).toBeVisible();
      await expect(band(page).locator(".band-source"), where).toBeVisible();
      await expect(band(page).locator(".report-notice"), where).toBeVisible();
      await expect(band(page).locator(".band-shot .shot-bar"), where).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 }), where).toHaveText("Demo page");
      const box = (await band(page).boundingBox())!;
      expect(box.height, where).toBe(first.height);
      expect(box.y, where).toBe(first.y);
    };
    for (const name of [/^What to fix first/, /^Failed/, /^Needs a human/, /^Not tested/, /^Coverage/, /^Overview/]) {
      await nav(page).getByRole("link", { name }).click();
      await expect(nav(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      await page.evaluate(() => window.scrollTo(0, 0));
      await same(String(name));
    }
    await page.goto(`/example/audit/#${findingAnchor(audit.failed[0]!)}`);
    await expect(page.locator("section.detail")).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 0));
    await same("a finding open");
  });

  test("Copy link shows Copied with a tick on the button, says so to screen readers, then reads Copy link again", async ({
    page,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.clock.install();
    await page.goto("/example/audit/?tab=failed");
    const button = band(page).getByRole("button", { name: "Copy link" });
    await button.click();

    // Its name is its visible words, "Copied" (WCAG 2.5.3); the hidden status says it too.
    const copied = band(page).getByRole("button", { name: "Copied", exact: true });
    await expect(copied).toHaveText("Copied");
    await expect(copied.locator("svg.copied-tick")).toBeVisible();
    expect(await copied.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe("rgb(55, 48, 163)");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    // Nothing written beside the button; the news is in a hidden status.
    await expect(band(page).locator(".copy-status")).toHaveCount(0);
    await expect(band(page).getByRole("status")).toHaveText("Link copied.");
    await expect(band(page).getByRole("status")).toHaveClass("visually-hidden");

    await page.clock.runFor(3100);
    await expect(button).toHaveText("Copy link");
    await expect(band(page).getByRole("status")).toHaveText("");
  });

  test("says Copied again for every copy, not only the first", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(`/example/audit/#${findingAnchor(audit.failed[0]!)}`);
    const copy = page
      .locator("section.detail")
      .getByRole("button", { name: /^Copy CSS/ })
      .first();
    const link = band(page).getByRole("button", { name: "Copy link" });
    // Every text each live region takes, in order: a message said again must be put in again.
    const record = (status: ReturnType<Page["locator"]>) =>
      status.evaluate((el) => {
        const said: (string | null)[] = [];
        (el as HTMLElement & { said?: (string | null)[] }).said = said;
        new MutationObserver(() => said.push(el.textContent)).observe(el, {
          childList: true,
          characterData: true,
          subtree: true,
        });
      });
    const said = (status: ReturnType<Page["locator"]>) =>
      status.evaluate((el) => (el as HTMLElement & { said?: (string | null)[] }).said ?? []);

    const copyStatus = copy.locator("xpath=following-sibling::*[@role='status']");
    await record(copyStatus);
    await copy.click();
    await expect(copyStatus).toHaveText("Copied.");
    await copy.click();
    await expect.poll(async () => (await said(copyStatus)).filter((text) => text === "Copied.").length).toBe(2);

    const linkStatus = band(page).getByRole("status");
    await record(linkStatus);
    await link.click();
    await expect(linkStatus).toHaveText("Link copied.");
    await band(page).getByRole("button", { name: "Copied", exact: true }).click();
    await expect.poll(async () => (await said(linkStatus)).filter((text) => text === "Link copied.").length).toBe(2);
  });

  test("draws the screenshot frame's buttons in the macOS colours", async ({ page }) => {
    await page.goto("/example/audit/");
    const colours = await band(page)
      .locator(".shot-dot")
      .evaluateAll((dots) => dots.map((d) => getComputedStyle(d).backgroundColor));
    expect(colours).toEqual(["rgb(255, 95, 87)", "rgb(254, 188, 46)", "rgb(40, 200, 64)"]);
  });
});

test.describe("tabs", () => {
  test("choosing a tab moves no other tab, though the chosen one's label is heavier (no layout shift)", async ({
    page,
  }) => {
    await page.goto("/example/audit/");
    const boxes = () =>
      nav(page)
        .getByRole("link")
        .evaluateAll((links) =>
          links.map((link) => link.getBoundingClientRect()).map((r) => ({ x: r.x, width: r.width })),
        );
    const before = await boxes();
    for (const name of [/^Failed/, /^Needs a human/, "Keyboard", "Coverage"]) {
      await nav(page).getByRole("link", { name }).click();
      await expect(nav(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
      expect(await boxes()).toEqual(before);
    }
  });

  test("show one view each, and keep it in the address, for Back and a reload", async ({ page }) => {
    await page.goto("/example/audit/");
    const views = ["#overview", "#fix-first", "#findings", "#coverage"];
    const showing = async () => {
      const shown: string[] = [];
      for (const id of views) if (await page.locator(id).isVisible()) shown.push(id);
      return shown;
    };
    expect(await showing()).toEqual(["#overview"]);
    await nav(page)
      .getByRole("link", { name: /^What to fix first/ })
      .click();
    await expect(page).toHaveURL(/\?tab=fix-first$/);
    expect(await showing()).toEqual(["#fix-first"]);
    await nav(page).getByRole("link", { name: "Coverage" }).click();
    await expect(page).toHaveURL(/\?tab=coverage$/);
    expect(await showing()).toEqual(["#coverage"]);
    await page.reload();
    await expect(nav(page).getByRole("link", { name: "Coverage" })).toHaveAttribute("aria-current", "page");
    expect(await showing()).toEqual(["#coverage"]);
    await nav(page).getByRole("link", { name: "Overview" }).click();
    await expect(page).toHaveURL(/\/example\/audit\/$/);
    expect(await showing()).toEqual(["#overview"]);
    // Each is a real link: it opens the same view in a new tab.
    await expect(nav(page).getByRole("link", { name: /^Failed/ })).toHaveAttribute("href", "?tab=failed");
    await expect(nav(page).getByRole("link", { name: "Overview" })).toHaveAttribute("href", "./");
  });

  test("open what old links showed: ?tab=, filters with no tab, the old navigation's fragments", async ({ page }) => {
    await page.goto("/example/audit/?tab=not-tested");
    await expect(nav(page).getByRole("link", { name: /^Not tested/ })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#panel-not-tested")).toBeVisible();

    await page.goto("/example/axe/?owner=content&level=A");
    await expect(nav(page).getByRole("link", { name: /^Failed/ })).toHaveAttribute("aria-current", "page");
    await page.goto("/example/audit/?cstatus=checked");
    await expect(nav(page).getByRole("link", { name: "Coverage" })).toHaveAttribute("aria-current", "page");

    await page.goto("/example/audit/#coverage-heading");
    await expect(page.locator("#coverage-heading")).toBeFocused();
    await expect(page).toHaveURL(/\/example\/audit\/\?tab=coverage$/);
    await page.goto("/example/audit/?tab=needs-human#findings-heading");
    await expect(page.locator("#panel-needs-human")).toBeVisible();
    await expect(page.locator("#findings-heading")).toBeFocused();
  });

  test("open a #finding- link under its own tab, and go back to that list", async ({ page }) => {
    const human = audit.needsHuman[0]!;
    await page.goto(`/example/audit/#${findingAnchor(human)}`);
    await expect(page.locator("section.detail")).toHaveAttribute("data-key", findingKey(human));
    await expect(nav(page).getByRole("link", { name: /^Needs a human/ })).toHaveAttribute("aria-current", "page");
    await page.getByRole("link", { name: "Back to Needs a human" }).click();
    await expect(page.locator("section.detail")).toHaveCount(0);
    await expect(page).toHaveURL(new RegExp(`\\?tab=needs-human#row-`));
    await expect(page.locator("#panel-needs-human")).toBeVisible();
    await expect(page.locator(`[id="row-${findingAnchor(human)}"]`)).toBeFocused();

    // Exempt text is listed under Failed.
    await page.goto(`/example/audit/#${findingAnchor(audit.exempt[0]!)}`);
    await expect(nav(page).getByRole("link", { name: /^Failed/ })).toHaveAttribute("aria-current", "page");
  });

  test("close an open finding when one is chosen, leaving focus on it", async ({ page }) => {
    await page.goto(`/example/audit/#${findingAnchor(audit.failed[0]!)}`);
    await expect(page.locator("section.detail")).toBeVisible();
    const coverage = nav(page).getByRole("link", { name: "Coverage" });
    await coverage.click();
    await expect(page.locator("section.detail")).toHaveCount(0);
    await expect(page.locator("#coverage")).toBeVisible();
    await expect(coverage).toBeFocused();
    await expect(page).toHaveURL(/\?tab=coverage$/);
  });

  test("stick under the site header, and never hide a control that takes focus (2.4.11)", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 500 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/example/audit/?tab=coverage");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--tabs-now")))
      .not.toBe("");
    const bar = page.getByTestId("report-tabs");
    expect(await bar.evaluate((el) => getComputedStyle(el).position)).toBe("sticky");

    // Scrolled down: the header slides away and the bar sticks at the top.
    await page.mouse.wheel(0, 1500);
    await expect.poll(() => bar.evaluate((el) => el.getBoundingClientRect().top)).toBe(0);

    // A control sitting just under the top of the window, where the bar covers it, then reached
    // with Tab: the page scrolls it clear. (One far off screen is centred whatever the padding,
    // so this is the case the scroll padding is for.)
    for (const [path, from, to] of [
      ["/example/audit/?tab=coverage", "#coverage-status", "#coverage-level"],
      [
        "/example/audit/?tab=failed",
        "#panel-failed .finding:nth-child(2) .finding-row",
        "#panel-failed .finding:nth-child(3) .finding-row",
      ],
      [
        "/example/audit/?tab=failed",
        "#panel-failed .finding:nth-child(4) .finding-row",
        "#panel-failed .finding:nth-child(5) .finding-row",
      ],
    ] as const) {
      await page.goto(path);
      await expect
        .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--tabs-now")))
        .not.toBe("");
      // Come down to it, so the site header slides away as it does when reading on.
      const at = await page.evaluate(
        ([target]) => document.querySelector(target)!.getBoundingClientRect().top + window.scrollY,
        [to] as const,
      );
      await page.evaluate((y) => window.scrollTo(0, y), at - 400);
      await page.waitForTimeout(100);
      await page.evaluate((y) => window.scrollTo(0, y), at - 10);
      await page.evaluate(
        ([before]) => (document.querySelector(before) as HTMLElement).focus({ preventScroll: true }),
        [from] as const,
      );
      await expect.poll(() => bar.evaluate((el) => el.getBoundingClientRect().top)).toBe(0);
      expect(await page.locator(to).evaluate((el) => el.getBoundingClientRect().top)).toBeLessThan(20);
      await page.keyboard.press("Tab");
      await expect(page.locator(to)).toBeFocused();
      const clear = await page.evaluate(() => {
        const focused = document.activeElement!.getBoundingClientRect();
        const tabs = document.querySelector(".report-tabs")!.getBoundingClientRect();
        const header = document.querySelector(".site-header")!.getBoundingClientRect();
        return focused.top - Math.max(tabs.bottom, header.bottom);
      });
      expect(clear, to).toBeGreaterThanOrEqual(0);
    }
  });

  test("the findings filters narrow to their column, so wider fonts can't push the page sideways", async ({ page }) => {
    // A select is as wide as its longest option ("WCAG Checker's voice control check"). CI's
    // fonts are wider than a desktop's, so this checks below 320px to leave room for them.
    await page.setViewportSize({ width: 280, height: 640 });
    await page.goto("/example/audit/?tab=failed");
    await expect(page.locator("#filter-probe")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(280);
  });

  test("a select's arrow sits as far in from its right edge as its text from its left", async ({ page }) => {
    // Chrome's own arrow sits a few pixels from the border whatever the padding, so the site
    // draws its own (globals.css, select). The arrow is the rightmost --color-text ink in the box.
    await page.goto("/example/audit/?tab=failed");
    const select = page.locator("#filter-probe");
    await expect(select).toBeVisible();
    const png = (await select.screenshot()).toString("base64");
    const gap = await page.evaluate(async (data) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const context = canvas.getContext("2d")!;
      context.drawImage(image, 0, 0);
      const pixels = context.getImageData(0, 0, image.width, image.height).data;
      let rightmost = -1;
      for (let y = 0; y < image.height; y++) {
        for (let x = 0; x < image.width; x++) {
          const i = (y * image.width + x) * 4;
          // Darker than the control border (#6b7280): only --color-text (#111827) ink.
          if (pixels[i]! + pixels[i + 1]! + pixels[i + 2]! < 150) rightmost = Math.max(rightmost, x);
        }
      }
      return image.width - 1 - rightmost;
    }, png);
    const space3 = await page.evaluate(
      () => parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--space-3")) * 16,
    );
    expect(gap).toBeGreaterThanOrEqual(space3);
  });
});

// The tab bar's three layouts (ReportTabs.tsx, globals.css): a button and a list on a phone, five
// links and a More button on a tablet, all nine links from 80rem. One set of links; CSS chooses.
test.describe("tab bar layouts", () => {
  test.use({ reducedMotion: "reduce" });

  const RESULTS = ["Overview", "What to fix first", "Failed", "Needs a human", "Not tested"];
  const CHECKS = ["Page structure", "Keyboard", "Narrow screen", "Coverage"];
  const ALL = [...RESULTS, ...CHECKS];
  const bar = (page: Page) => page.getByTestId("report-tabs");
  const sections = (page: Page) => nav(page).getByRole("button", { name: /Sections$|Close$/ });
  const more = (page: Page) => nav(page).getByRole("button", { name: /^More/ });
  const link = (page: Page, name: string) => nav(page).getByRole("link", { name: new RegExp(`^${name}`) });

  /** The labels of the links that show. */
  const showing = (page: Page) =>
    nav(page)
      .locator("a:visible .report-tab-label")
      .evaluateAll((labels) => labels.map((label) => label.textContent));

  async function open(page: Page, width: number, height = 800, path = "/example/audit/") {
    await page.setViewportSize({ width, height });
    await page.goto(path);
    await expect(page.locator("html")).not.toHaveAttribute("data-view-pending");
    // Measured by the bar's own script, so React is running.
    await expect
      .poll(() => page.evaluate(() => document.documentElement.style.getPropertyValue("--tabs-now")))
      .not.toBe("");
  }

  /** A font as wide on every machine: CI's own is wider than a desktop's, and may rightly wrap a row. */
  const sameFont = (page: Page) => page.addStyleTag({ content: ":root { --font-sans: Arial, sans-serif; }" });

  async function expectNoSidewaysScroll(page: Page, width: number) {
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }

  for (const width of [320, 390, 767]) {
    test(`a phone (${width}px): one button, which opens all nine below the bar, over the report`, async ({ page }) => {
      await open(page, width);
      await expect(more(page)).toBeHidden();
      expect(await showing(page)).toEqual([]);
      const button = sections(page);
      await expect(button).toHaveAccessibleName("Showing Overview Sections");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      const barBox = (await bar(page).boundingBox())!;
      expect(barBox.height).toBeGreaterThanOrEqual(60);
      expect([barBox.x, barBox.width]).toEqual([0, width]);
      expect((await button.boundingBox())!.width).toBe(width);

      const before = (await page.getByTestId("overview-sentence").boundingBox())!;
      const scrolled = await page.evaluate(() => window.scrollY);
      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      await expect(button).toHaveAccessibleName("Showing Overview Close");
      expect(await showing(page)).toEqual(ALL);
      // Over the report: what is under it doesn't move (the window may scroll to make room).
      const after = (await page.getByTestId("overview-sentence").boundingBox())!;
      const moved = (await page.evaluate(() => window.scrollY)) - scrolled;
      expect(after.y + moved).toBeCloseTo(before.y, 0);

      // One per row, below the bar, the counts lined up on the right.
      const boxes = await nav(page)
        .getByRole("link")
        .evaluateAll((all) => all.map((a) => a.getBoundingClientRect().toJSON() as DOMRect));
      const bottom = await bar(page).evaluate((el) => el.getBoundingClientRect().bottom);
      for (const [i, box] of boxes.entries()) {
        expect(box.top, ALL[i]).toBeGreaterThanOrEqual((i === 0 ? bottom : boxes[i - 1]!.bottom) - 1);
        expect(box.height, ALL[i]).toBeGreaterThanOrEqual(52);
      }
      const counts = await nav(page)
        .locator(".report-tab-count:visible")
        .evaluateAll((all) =>
          all.filter((c) => c.closest("a") !== null).map((c) => Math.round(c.getBoundingClientRect().right)),
        );
      expect(counts).toHaveLength(4);
      expect(new Set(counts).size).toBe(1);
      await expectNoSidewaysScroll(page, width);
    });
  }

  for (const width of [768, 1024, 1279]) {
    test(`a tablet (${width}px): five links and More, which opens the page checks`, async ({ page }) => {
      await open(page, width);
      await expect(sections(page)).toBeHidden();
      expect(await showing(page)).toEqual(RESULTS);
      const button = more(page);
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(button).toHaveAccessibleName("More");
      // One row, More at the right.
      await sameFont(page);
      const tops = await nav(page)
        .locator("a:visible, button:visible")
        .evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      expect((await bar(page).boundingBox())!.height).toBeGreaterThanOrEqual(60);

      await button.click();
      await expect(button).toHaveAttribute("aria-expanded", "true");
      expect(await showing(page)).toEqual(ALL);
      const list = (await nav(page).getByRole("list").last().boundingBox())!;
      const barBox = (await bar(page).boundingBox())!;
      expect(list.width).toBe(250);
      expect(list.x + list.width).toBeCloseTo(width, 0);
      expect(list.y).toBeCloseTo(barBox.y + barBox.height, 0);
      await expectNoSidewaysScroll(page, width);
    });
  }

  for (const width of [1280, 1600]) {
    test(`a laptop (${width}px): all nine in one row, no buttons`, async ({ page }) => {
      await open(page, width);
      await expect(nav(page).locator("button:visible")).toHaveCount(0);
      expect(await showing(page)).toEqual(ALL);
      await sameFont(page);
      const tops = await nav(page)
        .getByRole("link")
        .evaluateAll((all) => all.map((a) => Math.round(a.getBoundingClientRect().top)));
      expect(new Set(tops).size).toBe(1);
      await expectNoSidewaysScroll(page, width);
    });
  }

  test("a tablet row too wide for its window wraps, and never scrolls sideways", async ({ page }) => {
    await open(page, 768);
    await page.addStyleTag({ content: ".report-tab, .report-tabs button { letter-spacing: 0.12em; }" });
    expect(await showing(page)).toEqual(RESULTS);
    await expectNoSidewaysScroll(page, 768);
    for (const box of await nav(page)
      .locator("a:visible, button:visible")
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect))) {
      expect(box.right).toBeLessThanOrEqual(768);
    }
  });

  test("the bar is black, and the section showing is cut out of it", async ({ page }) => {
    for (const width of [390, 768, 1280]) {
      await open(page, width);
      const look = (el: Element) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color];
      expect(await bar(page).evaluate(look), `${width}`).toEqual(["rgb(17, 24, 39)", "rgb(255, 255, 255)"]);
      if (width === 390) await sections(page).click();
      expect(await link(page, "Overview").evaluate(look), `${width}`).toEqual([
        "rgb(245, 246, 250)",
        "rgb(17, 24, 39)",
      ]);
      await expect(bar(page).locator(".tag")).toHaveCount(0);
    }
  });

  test("on a phone, choosing a section closes the list and moves focus to its button", async ({ page }) => {
    await open(page, 390);
    await sections(page).focus();
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    await expect(link(page, "Overview")).toBeFocused();
    await link(page, "Failed").focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\?tab=failed$/);
    await expect(sections(page)).toBeFocused();
    await expect(sections(page)).toHaveAttribute("aria-expanded", "false");
    await expect(sections(page)).toHaveAccessibleName("Showing Failed 7 Sections");
    expect(await showing(page)).toEqual([]);
    await expect(page.locator("#panel-failed")).toBeVisible();
  });

  test("on a tablet, a page check closes the list and marks More; a result keeps focus", async ({ page }) => {
    await open(page, 768);
    const label = more(page).getByText("More", { exact: true });
    const before = await label.boundingBox();
    await more(page).click();
    await link(page, "Keyboard").click();
    await expect(page).toHaveURL(/\?tab=keyboard$/);
    await expect(more(page)).toBeFocused();
    expect(await showing(page)).toEqual(RESULTS);
    // Marked by its look, and in words for a screen reader; its label stays, so nothing shifts.
    await expect(more(page)).toHaveAccessibleName("More (showing Keyboard)");
    expect(await more(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(245, 246, 250)");
    expect((await label.boundingBox())!.x).toBe(before!.x);

    await more(page).click();
    await link(page, "Failed").click();
    await expect(link(page, "Failed")).toBeFocused();
    await expect(more(page)).toHaveAttribute("aria-expanded", "false");
    await expect(more(page)).toHaveAccessibleName("More");
    expect(await more(page).evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe("rgb(245, 246, 250)");
  });

  test("opened at a page check, a tablet's More is marked", async ({ page }) => {
    for (const [tab, name] of [
      ["structure", "Page structure"],
      ["keyboard", "Keyboard"],
      ["reflow", "Narrow screen"],
      ["coverage", "Coverage"],
    ] as const) {
      await open(page, 1024, 800, `/example/audit/?tab=${tab}`);
      await expect(more(page)).toHaveAccessibleName(`More (showing ${name})`);
      expect(await more(page).evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgb(245, 246, 250)");
    }
  });

  for (const [width, which] of [
    [390, sections],
    [768, more],
  ] as const) {
    test(`at ${width}px, Escape, a click outside and Tab out all close the list`, async ({ page }) => {
      await open(page, width);
      const button = which(page);
      const expanded = (value: "true" | "false") => expect(button).toHaveAttribute("aria-expanded", value);

      await button.click();
      await page.keyboard.press("Tab");
      await page.keyboard.press("Escape");
      await expanded("false");
      await expect(button).toBeFocused();

      await button.click();
      await expanded("true");
      await page.getByTestId("report-band").click({ position: { x: 5, y: 5 }, force: true });
      await expanded("false");

      // The button itself shuts it again.
      await button.click();
      await expanded("true");
      await button.click();
      await expanded("false");

      // Off the end of the list, and back before the button.
      await button.click();
      await link(page, "Coverage").focus();
      await page.keyboard.press("Tab");
      await expanded("false");
      expect(await page.evaluate(() => document.activeElement?.closest(".report-tabs") === null)).toBe(true);
      await button.click();
      const first = width === 390 ? button : link(page, "Overview");
      await first.focus();
      await page.keyboard.press("Shift+Tab");
      await expanded("false");
    });
  }

  test("a link opened in a new tab leaves the list open", async ({ page, context }) => {
    await open(page, 390);
    await sections(page).click();
    const opened = context.waitForEvent("page");
    await link(page, "Failed").click({ modifiers: ["ControlOrMeta"] });
    await (await opened).close();
    await expect(sections(page)).toHaveAttribute("aria-expanded", "true");
    await expect(page).toHaveURL(/\/example\/audit\/$/);
  });

  test("crossing a breakpoint closes the list and moves focus off what it hides", async ({ page }) => {
    const size = (width: number) => page.setViewportSize({ width, height: 800 });
    await open(page, 390);
    // A phone's button becomes the section showing.
    await sections(page).click();
    await expect(sections(page)).toBeFocused();
    await size(768);
    await expect(link(page, "Overview")).toBeFocused();
    expect(await showing(page)).toEqual(RESULTS);
    // A link that still shows keeps focus; one that doesn't hands it to the phone's button.
    await size(390);
    await expect(sections(page)).toBeFocused();
    expect(await showing(page)).toEqual([]);
    await sections(page).click();
    await link(page, "Failed").focus();
    await size(768);
    await expect(link(page, "Failed")).toBeFocused();
    await expect(more(page)).toHaveAttribute("aria-expanded", "false");
    // A page check, hidden by the tablet's row, hands it to More.
    await size(390);
    await sections(page).click();
    await link(page, "Keyboard").focus();
    await size(767);
    await expect(link(page, "Keyboard")).toBeFocused();
    await size(768);
    await expect(more(page)).toBeFocused();
    // More becomes the first page check, and a page check becomes More.
    await more(page).click();
    await size(1280);
    await expect(link(page, "Page structure")).toBeFocused();
    await size(1279);
    await expect(more(page)).toBeFocused();
    await expect(more(page)).toHaveAttribute("aria-expanded", "false");
    await size(390);
    await expect(sections(page)).toBeFocused();
  });

  for (const [width, height] of [
    [320, 420],
    [320, 256],
    [768, 420],
  ] as const) {
    test(`every link can be reached in a short window, ${width} by ${height}`, async ({ page }) => {
      await open(page, width, height);
      const button = width === 320 ? sections(page) : more(page);
      await button.focus();
      await page.keyboard.press("Enter");
      for (const name of width === 320 ? ALL : CHECKS) {
        await page.keyboard.press("Tab");
        await expect(link(page, name)).toBeFocused();
        const at = await link(page, name).evaluate((el) => {
          const r = el.getBoundingClientRect();
          const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
          return { top: r.top, bottom: r.bottom, seen: hit !== null && el.contains(hit) };
        });
        expect(at.seen, name).toBe(true);
        expect(at.top, name).toBeGreaterThanOrEqual(0);
        expect(at.bottom, name).toBeLessThanOrEqual(height);
      }
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\?tab=coverage$/);
    });
  }

  test("sticks on a phone under the site header, or at the top once that is away, hiding nothing focused", async ({
    page,
  }) => {
    await open(page, 390, 700, "/example/audit/?tab=failed");
    const tops = () =>
      page.evaluate(() => ({
        bar: document.querySelector(".report-tabs")!.getBoundingClientRect().top,
        header: document.querySelector(".site-header")!.getBoundingClientRect().bottom,
      }));
    await page.mouse.wheel(0, 2500);
    await expect.poll(async () => (await tops()).bar).toBe(0);
    await page.mouse.wheel(0, -300);
    await expect.poll(async () => (await tops()).header).toBeGreaterThan(0);
    // The header comes back above it, not over it.
    await expect.poll(async () => (await tops()).bar - (await tops()).header).toBe(0);
    // A control under the bar, reached by Tab, is scrolled clear of it (2.4.11).
    const to = page.locator("#panel-failed .finding:nth-child(3) .finding-row");
    const at = await to.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    await page.evaluate((y) => window.scrollTo(0, y - 400), at);
    await page.waitForTimeout(100);
    await page.evaluate((y) => window.scrollTo(0, y - 10), at);
    await page
      .locator("#panel-failed .finding:nth-child(2) .finding-row")
      .evaluate((el) => (el as HTMLElement).focus({ preventScroll: true }));
    await page.keyboard.press("Tab");
    await expect(to).toBeFocused();
    const clear = await to.evaluate(
      (el) =>
        el.getBoundingClientRect().top -
        Math.max(
          document.querySelector(".report-tabs")!.getBoundingClientRect().bottom,
          document.querySelector(".site-header")!.getBoundingClientRect().bottom,
        ),
    );
    expect(clear).toBeGreaterThanOrEqual(0);
  });

  test("scrolls with the page on a window too short for it to stick", async ({ page }) => {
    await open(page, 320, 256);
    expect(await bar(page).evaluate((el) => getComputedStyle(el).position)).not.toBe("sticky");
  });

  test("without JavaScript shows all nine links and no buttons, at every width", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL });
    const page = await context.newPage();
    for (const width of [320, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/example/audit/");
      await expect(nav(page).locator("a:visible"), `${width}`).toHaveCount(9);
      await expect(nav(page).locator("button:visible"), `${width}`).toHaveCount(0);
    }
    await context.close();
  });

  test("controls inside the bar draw their focus ring inside it: white on black, the accent where cut out", async ({
    page,
  }) => {
    await open(page, 768);
    const ring = () =>
      page.evaluate(() => {
        const style = getComputedStyle(document.activeElement!);
        return [style.outlineColor, parseFloat(style.outlineOffset) < 0];
      });
    await page.locator("#report-heading").focus();
    while (!(await link(page, "Overview").evaluate((el) => el === document.activeElement))) {
      await page.keyboard.press("Tab");
    }
    expect(await ring()).toEqual(["rgb(55, 48, 163)", true]);
    await page.keyboard.press("Tab");
    expect(await ring()).toEqual(["rgb(255, 255, 255)", true]);
  });
});

test.describe("overview", () => {
  test("leads with one plain sentence, the criteria for a person and four counts", async ({ page }) => {
    await page.goto("/example/audit/");
    await expect(page.getByTestId("overview-sentence")).toHaveText(
      "WCAG Checker found 7 failures in what it measured. 4 findings need a person to judge, and 1 piece of text wasn't tested, with its reason.",
    );
    await expect(page.getByTestId("overview-criteria")).toHaveText(
      "And 52 of the 86 WCAG 2.2 criteria can only be checked by a person.",
    );
    const cards = page.getByRole("list", { name: "Counts" }).getByRole("listitem");
    await expect(cards.locator(".stat-value")).toHaveText(["7", "4", "1", "52"]);
    await expect(cards.locator(".stat-label")).toHaveText([
      "Failed",
      "Needs a human",
      "Not tested",
      "Criteria for a person",
    ]);
    // The last, the point of the row, has the heaviest edge.
    expect(await cards.nth(3).evaluate((el) => getComputedStyle(el).borderTopWidth)).toBe("2px");
  });

  test("its cards are found by their headings, not as landmarks of their own", async ({ page }) => {
    await page.goto("/example/audit/");
    const charts = [
      "What was measured",
      "Failures by WCAG level",
      "Coverage of WCAG 2.2 criteria",
      "Fixes that clear the most failures",
      "Failures by WCAG principle",
    ];
    for (const name of ["How the page was scanned", "Give this to your agent", ...charts]) {
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name, exact: true })).toHaveCount(0);
    }
    // In the overview, one landmark: "At a glance", around the charts.
    const regions = page.getByRole("region", { name: "Overview", exact: true }).getByRole("region");
    await expect(regions).toHaveCount(1);
    await expect(regions).toHaveAccessibleName("At a glance");
  });
});

test.describe("opened finding", () => {
  test("draws where it is on the page in the wide column, large enough to see", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    // The audit fixture's first failure: a paragraph the full width of the page.
    await page.goto(`/example/audit/#${findingAnchor(audit.failed[0]!)}`);
    const crop = page.locator("section.detail .crop-frame");
    await expect(crop).toBeVisible();
    const main = (await page.locator("section.detail .detail-main").boundingBox())!;
    const frame = (await crop.boundingBox())!;
    expect(frame.width).toBeGreaterThanOrEqual(600);
    // It is in the wide column, beside the sharing, not under it.
    expect(frame.x).toBeGreaterThanOrEqual(main.x);
    expect(frame.x + frame.width).toBeLessThanOrEqual(main.x + main.width);
    // Near the top: right under what's wrong, before the samples and the facts.
    const firstSample = (await page.locator("section.detail .swatch-pair-detail").boundingBox())!;
    expect(frame.y + frame.height).toBeLessThan(firstSample.y);
    // A band of the page, not a thin strip: the full-width line's crop is a fair height too.
    expect(frame.height).toBeGreaterThanOrEqual(100);
  });

  test("stacks the samples, now then each fix, each with its words beside it", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/example/audit/#${findingAnchor(audit.failed[0]!)}`);
    const samples = page.locator("section.detail .swatch-pair-detail .swatch");
    await expect(samples).toHaveCount(3);
    const boxes = await samples.evaluateAll((all) => all.map((s) => s.getBoundingClientRect().toJSON() as DOMRect));
    for (const [i, box] of boxes.entries()) {
      // One per line, in order, all starting at the same left edge.
      if (i > 0) {
        expect(box.top, `sample ${i}`).toBeGreaterThan(boxes[i - 1]!.bottom);
        expect(box.left, `sample ${i}`).toBeCloseTo(boxes[0]!.left, 0);
      }
    }
    // The words sit beside the picture, not under it.
    const canvas = (await samples.first().locator("canvas").boundingBox())!;
    const words = (await samples.first().locator(".swatch-label").boundingBox())!;
    expect(words.x).toBeGreaterThanOrEqual(canvas.x + canvas.width);
  });
});
