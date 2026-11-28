// The report's frame (design D2): the header band, the tab bar and the address that holds the
// tab, the band the same on every tab, the sticky tabs leaving focus in sight, the overview's
// sentence and its zero states, on the built viewer with the engine's real reports.
import { expect, test, type Page } from "@playwright/test";
import { findingAnchor, findingKey } from "../../src/lib/finding-key";
import type { Report } from "../../src/lib/report";
import { fixtureBytes, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

const audit = fixtureJson("audit");
const nav = (page: Page) => page.getByRole("navigation", { name: "In this report" });
const band = (page: Page) => page.getByTestId("report-band");

/** Opens a report from "files", as someone would from /view/, with its screenshot or without. */
async function openReport(page: Page, report: Report, withScreenshot: boolean) {
  await page.goto("/view/");
  const files = [{ name: "audit.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(report)) }];
  if (withScreenshot)
    files.push({ name: "audit.jpg", mimeType: "image/jpeg", buffer: Buffer.from(fixtureBytes("audit.jpg")) });
  await page.getByLabel("Choose report files or a .zip").setInputFiles(files);
  await expect(page.locator("#report-heading")).toHaveText(report.target.title);
}

/** The audit fixture with every failure taken out: nothing failed, the rest as it was. */
function zeroFailures(): Report {
  return { ...audit, target: { ...audit.target, title: "Nothing failed" }, failed: [], fixGroups: [] };
}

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

  test("leaves the screenshot's frame out when there is no screenshot, and the text takes the width", async ({
    page,
  }) => {
    await openReport(page, audit, false);
    await expect(band(page).locator(".band-shot")).toHaveCount(0);
    await expect(band(page)).toHaveClass(/no-shot/);
    await expect(band(page).locator(".band-source")).toHaveText("Report · opened from a file, in this browser");
    const notice = await band(page).locator(".report-notice").boundingBox();
    expect(notice!.width).toBeGreaterThan(1000);
  });

  test("offers to open the address only when it is a web address, and cuts a long one with the whole still there", async ({
    page,
  }) => {
    await page.goto("/example/audit/");
    await expect(band(page).getByRole("link", { name: /^Open/ })).toHaveCount(0);

    const long = `https://shop.example.com/collections/${"silk-sleepwear-".repeat(12)}?page=2`;
    await openReport(page, { ...audit, target: { ...audit.target, finalUrl: long, requestedUrl: long } }, true);
    const open = band(page).getByRole("link", { name: "Open the scanned page" });
    await expect(open).toHaveAttribute("href", long);
    const box = await open.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    const address = band(page).locator(".address-text");
    await expect(address).toHaveText(long);
    expect(
      await address.evaluate((el) => [getComputedStyle(el).textOverflow, el.scrollWidth > el.clientWidth]),
    ).toEqual(["ellipsis", true]);
    // Written out whole in "How the page was scanned".
    await expect(page.locator(".conditions")).toContainText(long);

    // Never for an address that isn't http or https.
    const script = "javascript:alert(1)";
    await openReport(page, { ...audit, target: { ...audit.target, finalUrl: script, requestedUrl: script } }, true);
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

    const copied = band(page).getByRole("button", { name: "Copied", exact: true });
    await expect(copied).toBeVisible();
    await expect(copied.locator("svg.copied-tick")).toBeVisible();
    expect(await copied.evaluate((el) => getComputedStyle(el).borderTopColor)).toBe("rgb(55, 48, 163)");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(page.url());
    // Nothing written beside the button; the news is in a hidden status.
    await expect(band(page).locator(".copy-status")).toHaveCount(0);
    await expect(band(page).getByRole("status")).toHaveText("Link copied.");
    await expect(band(page).getByRole("status")).toHaveClass("visually-hidden");

    await page.clock.runFor(3100);
    await expect(button).toBeVisible();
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

  test("wrap on a 320px window with no sideways scrolling, and don't stick there", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/example/audit/");
    const bar = page.getByTestId("report-tabs");
    expect(await bar.evaluate((el) => getComputedStyle(el).position)).toBe("static");
    for (const name of [/^Overview/, /^What to fix first/, /^Failed/, /^Needs a human/, /^Not tested/, /^Coverage/]) {
      const link = nav(page).getByRole("link", { name });
      await link.click();
      const box = await link.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320);
      expect(box!.height).toBeGreaterThanOrEqual(44);
      expect(await page.evaluate(() => document.documentElement.scrollWidth), String(name)).toBeLessThanOrEqual(320);
    }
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
    for (const name of ["How the page was scanned", "Your decisions"]) {
      await expect(page.getByRole("heading", { name, exact: true })).toBeVisible();
      await expect(page.getByRole("region", { name, exact: true })).toHaveCount(0);
    }
  });

  test("with nothing failed, says so plainly and draws no result: a 0 in a ring, no tick", async ({ page }) => {
    await openReport(page, zeroFailures(), true);
    await expect(page.getByTestId("overview-sentence")).toHaveText(
      "Nothing WCAG Checker measured failed. 4 findings need a person to judge, and 1 piece of text wasn't tested, with its reason.",
    );
    await expect(page.getByTestId("chart-levels").getByTestId("chart-empty")).toHaveText("0No failures at any level");
    await expect(page.getByTestId("chart-principles").getByTestId("chart-empty")).toHaveText(
      "0No failures under any principle",
    );
    await expect(page.getByTestId("chart-fixes").getByTestId("chart-empty")).toHaveText("0Nothing failed, so no fixes");
    // No bars and no tables of zeros in those three; nothing drawn that reads as a pass.
    for (const id of ["chart-levels", "chart-principles", "chart-fixes"]) {
      await expect(page.getByTestId(id).locator(".bar-row, table, svg")).toHaveCount(0);
    }
    expect(bannedWordsIn(await page.locator(".report").innerText(), true)).toEqual([]);
    await nav(page)
      .getByRole("link", { name: /^What to fix first/ })
      .click();
    await expect(page.locator("#fix-first")).toContainText("Nothing failed, so there is nothing to fix first.");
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
    // It is in the wide column, beside the decision and sharing, not under them.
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
