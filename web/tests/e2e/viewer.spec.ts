// The built viewer in a real browser, with the engine's real reports from web/fixtures/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { SWATCH_CHIP, SWATCH_HEIGHT, SWATCH_WIDTH } from "../../src/components/Swatch";
import { cropFor } from "../../src/lib/crop";
import { findingAnchor, findingKey, type AnyFinding } from "../../src/lib/finding-key";
import { fixtureBytes, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

const OUT = fileURLToPath(new URL("../../out", import.meta.url));

function hex(rgb: [number, number, number]): string {
  return `#${rgb.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

/** The colour of one CSS pixel of a swatch's canvas, read back from what was drawn. */
async function canvasPixel(canvas: Locator, x: number, y: number): Promise<string> {
  const rgb = await canvas.evaluate(
    (element, [px, py]) => {
      const c = element as HTMLCanvasElement;
      const scale = c.width / c.clientWidth;
      const data = c.getContext("2d")?.getImageData(Math.floor(px * scale), Math.floor(py * scale), 1, 1).data;
      return data === undefined ? null : [data[0], data[1], data[2]];
    },
    [x, y] as const,
  );
  expect(rgb, "canvas pixel").not.toBeNull();
  return hex(rgb as [number, number, number]);
}

/** A finding's row in the findings list, found by its key (lib/finding-key.ts). */
function row(page: Page, finding: AnyFinding): Locator {
  return page.locator(`.finding[data-key=${JSON.stringify(findingKey(finding))}]`);
}

/** Each example is on its own page (/example/<name>/), under its own title. */
const EXAMPLES = {
  "fix-groups": "Demo page: shared colours",
  audit: "Demo page",
  axe: "Demo page: axe-core rules",
  reveal: "Demo page: revealed on scroll",
} as const;

async function showExample(page: Page, name: keyof typeof EXAMPLES) {
  await page.goto(`/example/${name}/`);
  await expect(page.getByRole("heading", { level: 1, name: EXAMPLES[name], exact: true })).toBeVisible();
}

test.describe("viewer start page", () => {
  test("says nothing is uploaded, and has its landmarks", async ({ page }) => {
    await page.goto("/view/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("WCAG Checker report viewer");
    await expect(page.getByRole("main")).toContainText("nothing is uploaded");
    await expect(page.getByRole("contentinfo")).toContainText("nothing you open is uploaded");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Open a report" }),
    ).toHaveAttribute("href", "/view/");
  });

  test("every control can be reached and used from the keyboard", async ({ page }) => {
    await page.goto("/view/");
    const reached: string[] = [];
    for (let i = 0; i < 7; i++) {
      await page.keyboard.press("Tab");
      reached.push(
        await page.evaluate(() => {
          const el = document.activeElement as HTMLElement | null;
          if (el === null) return "nothing";
          return el.id !== "" ? `#${el.id}` : `${el.tagName.toLowerCase()}:${el.textContent?.trim()}`;
        }),
      );
    }
    expect(reached).toEqual([
      "a:Skip to main content",
      "a:WCAG Checker",
      "a:Open a report",
      "a:Example report",
      "#open-files",
      "#open-folder",
      "button:View an example report",
    ]);

    // The skip link goes to main.
    await page.goto("/view/");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Enter");
    await expect(page.locator("main")).toBeFocused();

    // The example button works from the keyboard and takes focus to the report.
    await page.getByRole("button", { name: "View an example report" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#report-heading")).toBeFocused();
    await expect(page.locator("#report-heading")).toHaveText("Demo page: shared colours");

    // Then the header's buttons, the report's tabs (with their counts), each chart's controls in
    // card order, and the decisions download; then the fix groups, once their tab is chosen.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Copy link" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Save as PDF" })).toBeFocused();
    const nav = page.getByRole("navigation", { name: "In this report" });
    for (const name of [
      "Overview",
      "What to fix first 4",
      "Failed 15",
      "Needs a human 2",
      "Not tested 0",
      "Page structure",
      "Keyboard",
      "Narrow screen",
      "Coverage",
    ]) {
      await page.keyboard.press("Tab");
      await expect(nav.getByRole("link", { name, exact: true })).toBeFocused();
    }
    const charts = page.locator("#at-a-glance");
    const steps: [string, Locator][] = [
      ["what each count", charts.locator("summary", { hasText: "What each count is made of" })],
      ["measured table", charts.locator("summary", { hasText: "Table: What was measured" })],
      ["levels table", charts.locator("summary", { hasText: "Table: Failures by WCAG level" })],
      ["coverage link", charts.getByRole("link", { name: "The coverage table" })],
      ["coverage table", charts.locator("summary", { hasText: "Table: Coverage of WCAG 2.2 criteria" })],
      ["fix-first link", charts.getByRole("link", { name: "What to fix first" })],
      ["fixes table", charts.locator("summary", { hasText: "Table: Fixes that clear the most failures" })],
      ["principles table", charts.locator("summary", { hasText: "Table: Failures by WCAG principle" })],
    ];
    for (const [what, target] of steps) {
      await page.keyboard.press("Tab");
      await expect(target, what).toBeFocused();
    }
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Download probe-decisions.json" })).toBeFocused();

    // Back up to the tabs: What to fix first with Enter, then its first group's members open with
    // Enter, and the next group's copy button.
    await nav.getByRole("link", { name: "What to fix first 4", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\?tab=fix-first$/);
    await page.locator("details.members summary").first().focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("details.members").first()).toHaveAttribute("open", "");
    await page.keyboard.press("Tab");
    await expect(page.locator("details.members").first().getByRole("link").first()).toBeFocused();
  });
});

test.describe("example report", () => {
  test("shows one example under an introduction, with nothing to choose between", async ({ page }) => {
    await page.goto("/example/");
    // The introduction holds the page's h1; the report's title is one line under it.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("See what a scan shows");
    await expect(page.locator("#report-heading")).toHaveText("Demo page");
    expect(await page.locator("#report-heading").evaluate((el) => el.tagName)).toBe("H2");
    await expect(page.getByRole("navigation", { name: /Pages/ })).toHaveCount(0);
    const intro = page.getByRole("region", { name: "See what a scan shows" });
    await expect(intro.getByRole("link", { name: "Scan your own page" })).toHaveAttribute("href", "/#scan-url");
    await expect(intro.getByRole("link", { name: "Open a report file" })).toHaveAttribute("href", "/view/");
    // The picture is an illustration of a site design, and says so: it isn't the scanned page.
    await expect(intro.getByRole("img")).toHaveAttribute("alt", /^The home page of Steller, a web design studio/);
    await expect(intro.locator("figcaption")).toHaveText(
      "Illustration only: the report below is a scan of WCAG Checker’s demo page, not of this design.",
    );
    await expect(intro.getByRole("img")).toHaveJSProperty("complete", true);
    expect(await intro.getByRole("img").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    // The example with every kind of result: the audit report, under its own title.
    const report = fixtureJson("audit");
    await expect(page.locator(".report-notice")).toHaveText(report.notice);
    await expect(page.getByTestId("report-band")).not.toContainText("file:");
    await expect(page.getByTestId("chart-measured").locator(".measured-detail li")).toHaveText([
      /^Failed: /,
      /^Needs a human: /,
      /^Not tested: /,
    ]);
    // The counts live in the "What was measured" chart, once; no second set of count cards.
    await expect(page.locator(".count-card")).toHaveCount(0);
    // Only the example here: opening your own reports is the viewer's job (/view/).
    await expect(page.locator(".open-panel")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Choose files to open" })).toHaveCount(0);
  });

  test("has a page per example, each its one report under a title that means something", async ({ page }) => {
    for (const [name, title] of [
      ["fix-groups", "Demo page: shared colours"],
      ["audit", "Demo page"],
      ["axe", "Demo page: axe-core rules"],
      ["reveal", "Demo page: revealed on scroll"],
      ["keyboard", "Demo page: keyboard and voice control"],
    ]) {
      await page.goto(`/example/${name}/`);
      await expect(page.getByRole("heading", { level: 1 }), name).toHaveText(title as string);
      await expect(page.getByRole("navigation", { name: /Pages/ }), name).toHaveCount(0);
    }
  });

  test("shows each fix group, in the engine's order, with its colours and counts", async ({ page }) => {
    await page.goto("/example/fix-groups/?tab=fix-first");
    const report = fixtureJson("fix-groups");
    const items = page.locator(".fix-group");
    await expect(items).toHaveCount(report.fixGroups.length);
    for (const [i, group] of report.fixGroups.entries()) {
      const item = items.nth(i);
      await expect(item).toHaveAttribute("data-group-id", group.id);
      await expect(item.locator(".fix-meta")).toContainText(`${group.count} failures`);
      await expect(item.getByRole("heading").getByText(`Level ${group.level}`, { exact: true })).toBeVisible();
      for (const fix of group.contrast?.fixes ?? []) {
        await expect(item.locator(".fix-headline")).toContainText(fix.colour);
        await expect(item.locator("code").first()).toHaveText(`color: ${fix.colour};`);
      }
      // A link to each finding it holds.
      await expect(item.locator('a[href^="#finding-"]')).toHaveCount(group.findings.length);
    }
    await expect(items.nth(0).locator(".fix-headline")).toHaveText("Grey text #777777: no single replacement colour");
    await expect(items.nth(0).locator(".unavailable")).toHaveText(/^No shared AA or AAA colour\. No one colour works/);
    await expect(items.nth(1).locator(".fix-headline")).toHaveText("Lighten blue-grey text #9397ab to #abb0c4 (AAA)");
    await expect(items.nth(1)).toContainText("the lowest contrast was 7.04:1");
    await expect(items.nth(3).locator(".unavailable")).toContainText(
      "No shared AAA colour. A shared colour was computed",
    );
  });

  test("draws each swatch in the report's colours, with the colours written beside it", async ({ page }) => {
    await page.goto("/example/fix-groups/?tab=fix-first");
    const group = page.locator('[data-group-id="contrast-9397ab-aaa"]');
    // The small tiles, named for screen readers with their colours, then the full samples.
    await expect(group.locator('[data-role="now-tile"] canvas')).toHaveAttribute("data-ink", "#9397ab");
    await expect(group.locator('[data-role="fix-tile"] canvas')).toHaveAttribute("data-ink", "#abb0c4");
    await group.getByText("Colours and ratios").click();
    const now = group.locator('[data-role="now"] canvas').first();
    const fix = group.locator('[data-role="fix"] canvas').first();
    // The chip at the left is solid ink; the corner is the ground.
    const chip = { x: SWATCH_CHIP.x + SWATCH_CHIP.size / 2, y: SWATCH_CHIP.y + SWATCH_CHIP.size / 2 };
    expect(await canvasPixel(now, chip.x, chip.y)).toBe("#9397ab");
    expect(await canvasPixel(now, 2, 2)).toBe("#151825");
    expect(await canvasPixel(fix, chip.x, chip.y)).toBe("#abb0c4");
    expect(await canvasPixel(fix, 2, 2)).toBe("#151825");
    // The colours in words beside the picture, with the exact values, and the ratio measured.
    await expect(group.locator('[data-role="now"] .swatch-label').first()).toHaveText(
      "Now: 6.10:1 Text blue-grey (#9397ab) on very dark blue-grey (#151825)",
    );
    await expect(group.locator('[data-role="fix"] .swatch-label').first()).toHaveText(
      "AAA fix Text light blue-grey (#abb0c4) on very dark blue-grey (#151825)",
    );
  });

  test("draws the page's own text in each sample, ink pixels and all, large enough to read", async ({ page }) => {
    await page.goto("/example/fix-groups/?tab=fix-first");
    await page.locator('[data-group-id="contrast-9397ab-aaa"]').getByText("Colours and ratios").click();
    const now = page.locator('[data-group-id="contrast-9397ab-aaa"] [data-role="now"] canvas').first();
    const size = await now.boundingBox();
    expect(size!.width).toBeGreaterThanOrEqual(SWATCH_WIDTH - 1);
    expect(size!.height).toBeGreaterThanOrEqual(SWATCH_HEIGHT - 1);
    // Right of the chip, where the text is drawn, some pixels are ink-coloured (anti-aliased text
    // is a blend, so look for any pixel well away from the ground).
    const inked = await now.evaluate(
      (element, left) => {
        const c = element as HTMLCanvasElement;
        const scale = c.width / c.clientWidth;
        const data = c
          .getContext("2d")!
          .getImageData(Math.floor(left * scale), 0, c.width - Math.floor(left * scale), c.height).data;
        let count = 0;
        for (let i = 0; i < data.length; i += 4) {
          if (data[i]! > 0x60 && data[i + 2]! > 0x80) count++;
        }
        return count;
      },
      SWATCH_CHIP.x * 2 + SWATCH_CHIP.size,
    );
    expect(inked).toBeGreaterThan(50);
  });

  test("outlines a finding's box on the screenshot crop", async ({ page }) => {
    await showExample(page, "audit");
    // The rows' crops are in the printout (on screen, each is in its finding's detail).
    await page.emulateMedia({ media: "print" });
    const report = fixtureJson("audit");
    const evidence = report.evidence;
    expect(evidence).not.toBeNull();
    for (const [index, finding] of report.failed.entries()) {
      const box = finding.box;
      expect(box, `failed[${index}].box`).not.toBeNull();
      const item = row(page, finding);
      await item.scrollIntoViewIfNeeded();
      const image = await item.locator(".crop-image").boundingBox();
      const outline = await item.getByTestId("crop-outline").boundingBox();
      expect(image).not.toBeNull();
      expect(outline).not.toBeNull();
      // The whole screenshot is laid out scaled; the outline must sit on the box at that scale,
      // cut only where the crop ends (lib/crop.ts: a tall box shows its top part).
      const scale = image!.width / evidence!.width;
      const expected = cropFor(box, evidence!)!.outline;
      expect(expected.x).toBe(box!.x);
      expect(expected.y).toBe(box!.y);
      expect(expected.width).toBeLessThanOrEqual(box!.width);
      expect(outline!.x).toBeCloseTo(image!.x + expected.x * scale, 0);
      expect(outline!.y).toBeCloseTo(image!.y + expected.y * scale, 0);
      expect(outline!.width).toBeCloseTo(expected.width * scale, 0);
      expect(outline!.height).toBeCloseTo(expected.height * scale, 0);
      await expect(item.locator(".crop-image")).toHaveJSProperty("complete", true);
      expect(await item.locator(".crop-image").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(
        evidence!.width,
      );
    }
  });

  test("says why there is no crop for an element with no box", async ({ page }) => {
    await showExample(page, "axe");
    const framed = page.locator(".finding", { has: page.locator("code", { hasText: "iframe >>> frame >>> #framed" }) });
    await expect(framed.locator(".crop")).toHaveCount(0);
    await expect(framed.locator(".crop-note")).toContainText("No crop: this element has no place on the screenshot");
  });

  test("fits a 320px-wide window (400% zoom) without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const title of Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[]) {
      await showExample(page, title);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, title).toBeLessThanOrEqual(320);
    }
  });

  test("has its own navigation with counts, which chooses a findings tab, and doesn't print", async ({ page }) => {
    const audit = fixtureJson("audit");
    await page.goto("/example/audit/");
    const nav = page.getByRole("navigation", { name: "In this report" });
    await expect(nav.getByRole("link")).toHaveText([
      `Overview`,
      `What to fix first${audit.fixGroups.length}`,
      `Failed${audit.failed.length}`,
      `Needs a human${audit.needsHuman.length + (audit.structure?.needsHuman.length ?? 0)}`,
      `Not tested${audit.notTested.length}`,
      "Page structure",
      "Keyboard",
      "Narrow screen",
      "Coverage",
    ]);
    // The overview shows first, and only it is marked.
    const marked = nav.locator("[aria-current]");
    await expect(marked).toHaveCount(1);
    await expect(marked).toHaveAccessibleName("Overview");
    await expect(marked).toHaveAttribute("aria-current", "page");
    await nav.getByRole("link", { name: /^Needs a human/ }).click();
    await expect(page).toHaveURL(/\/example\/audit\/\?tab=needs-human$/);
    await expect(marked).toHaveCount(1);
    await expect(nav.getByRole("link", { name: /^Needs a human/ })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#panel-needs-human")).toBeInViewport();

    // From an open finding, a tab closes it and shows its view.
    await page.goto(`/example/audit/#${findingAnchor(audit.failed[0]!)}`);
    await expect(page.locator("section.detail")).toBeVisible();
    await nav.getByRole("link", { name: "Coverage" }).click();
    await expect(page.locator("section.detail")).toHaveCount(0);
    await expect(page.locator("#coverage-heading")).toBeVisible();
    await expect(nav.getByRole("link", { name: "Coverage" })).toHaveAttribute("aria-current", "page");

    await page.emulateMedia({ media: "print" });
    await expect(nav).toBeHidden();
  });

  test("puts its navigation above the report on a narrow window, and opens a finding there without sideways scrolling", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    const audit = fixtureJson("audit");
    await page.goto("/example/audit/");
    const nav = await page.getByRole("navigation", { name: "In this report" }).boundingBox();
    const lead = await page.getByTestId("overview-sentence").boundingBox();
    expect(nav!.width).toBeLessThanOrEqual(320);
    expect(nav!.y + nav!.height).toBeLessThanOrEqual(lead!.y);
    // The links wrap as tiles in two even columns, every one inside the window and 44px tall.
    const links = page.getByRole("navigation", { name: "In this report" }).getByRole("link");
    const boxes = await links.evaluateAll((all) => all.map((a) => a.getBoundingClientRect().toJSON() as DOMRect));
    expect(boxes).toHaveLength(9);
    for (const [i, box] of boxes.entries()) {
      expect(box.height, `link ${i}`).toBeGreaterThanOrEqual(44);
      expect(box.left, `link ${i}`).toBeGreaterThanOrEqual(0);
      expect(box.right, `link ${i}`).toBeLessThanOrEqual(320);
    }
    expect(new Set(boxes.map((b) => Math.round(b.left))).size).toBe(2);
    for (const target of [audit.failed[6]!, audit.needsHuman[0]!]) {
      await page.goto(`/example/audit/#${findingAnchor(target)}`);
      await expect(page.locator("section.detail")).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth), target.selector).toBeLessThanOrEqual(320);
    }
  });

  test("copies the CSS fix line", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/example/fix-groups/?tab=fix-first");
    await page.getByRole("button", { name: "Copy CSS, AAA colour for #9397ab" }).click();
    await expect(page.locator('[data-group-id="contrast-9397ab-aaa"] .copy-status')).toHaveText("Copied.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("color: #abb0c4;");
  });

  test("never shows a verdict, a score or a percentage", async ({ page }) => {
    for (const title of Object.keys(EXAMPLES) as (keyof typeof EXAMPLES)[]) {
      await showExample(page, title);
      expect(bannedWordsIn(await page.locator("body").innerText(), true), title).toEqual([]);
    }
  });
});

test.describe("opening files", () => {
  test("opens a results folder's zip, with its pages and screenshots", async ({ page }) => {
    const audit = fixtureJson("audit");
    const reveal = fixtureJson("reveal");
    const zip = zipSync({
      "page-001.url": strToU8(audit.target.requestedUrl),
      "page-001.exit": strToU8("0"),
      "page-001.json": strToU8(JSON.stringify({ ...audit, evidence: { ...audit.evidence, file: "page-001.jpg" } })),
      "page-001.jpg": fixtureBytes("audit.jpg"),
      "page-002.url": strToU8("http://127.0.0.1:59999/"),
      "page-002.exit": strToU8("3"),
      "page-002.json": strToU8(""),
      "page-002.err": strToU8("Could not load the page: net::ERR_CONNECTION_REFUSED"),
      "page-003.url": strToU8(reveal.target.requestedUrl),
      "page-003.exit": strToU8("0"),
      "page-003.json": strToU8(JSON.stringify({ ...reveal, evidence: { ...reveal.evidence, file: "page-003.jpg" } })),
      "page-003.jpg": fixtureBytes("reveal.jpg"),
    });
    await page.goto("/view/");
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "probe-reports.zip",
      mimeType: "application/zip",
      buffer: Buffer.from(zip),
    });
    const list = page.getByRole("navigation", { name: /Pages/ });
    await expect(list.getByRole("button")).toHaveText([
      "Audit fixture",
      "Not scanned: http://127.0.0.1:59999/",
      "Reveal on scroll",
    ]);
    await expect(page.locator("#report-heading")).toBeFocused();
    // The screenshot named in the zip shows in the header band, and in the crops.
    await expect(page.getByTestId("report-band").locator(".band-shot img")).toBeVisible();
    await expect(row(page, audit.failed[0]!).locator(".crop-image")).toHaveCount(1);

    await list.getByRole("button", { name: "Not scanned: http://127.0.0.1:59999/" }).click();
    await expect(page.locator(".report")).toContainText("exit code 3");
    await expect(page.locator(".report")).toContainText("net::ERR_CONNECTION_REFUSED");
  });

  test("opens a report without its screenshot, and says the crops need it", async ({ page }) => {
    await page.goto("/view/");
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "reveal.json",
      mimeType: "application/json",
      buffer: Buffer.from(fixtureBytes("reveal.json")),
    });
    await expect(page.locator("#report-heading")).toHaveText("Reveal on scroll");
    await expect(page.locator(".report .problem").first()).toContainText("names its screenshot reveal.jpg");
    await expect(row(page, fixtureJson("reveal").failed[0]!).locator(".crop-note")).toHaveText(
      /No crop: the screenshot \(reveal\.jpg\) wasn.t opened/,
    );
  });

  test("refuses a report from a newer version of WCAG Checker with a clear message", async ({ page }) => {
    await page.goto("/view/");
    const newer = { ...fixtureJson("reveal"), schemaVersion: 6 };
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "page-001.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(newer)),
    });
    await expect(page.locator(".report .problem")).toContainText(
      "This report was made by a newer version of WCAG Checker (report format 6). This viewer reads format 5",
    );
  });

  test("loads no example report's data until an example is asked for", async ({ page }) => {
    const audit = fixtureJson("audit");
    const scripts: Promise<string>[] = [];
    page.on("response", (response) => {
      if (response.request().resourceType() === "script") scripts.push(response.text());
    });
    await page.goto("/view/");
    await expect(page.getByRole("heading", { name: "Open a report" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    const holdsExample = async () => (await Promise.all(scripts)).some((text) => text.includes(audit.target.finalUrl));
    expect(await holdsExample()).toBe(false);

    // Asked for, the examples load then.
    await page.getByRole("button", { name: "View an example report" }).click();
    await expect(page.getByRole("navigation", { name: /Pages/ }).getByRole("button").first()).toHaveText(
      EXAMPLES["fix-groups"],
    );
    expect(await holdsExample()).toBe(true);
  });

  test("a report the viewer can't draw says so, keeps the site around it, and offers a way on", async ({ page }) => {
    // Passes the file checks (the right fields and lists) but a finding in it is empty.
    const broken = { ...fixtureJson("audit"), failed: [{}] };
    await page.goto("/view/");
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "broken.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(broken)),
    });
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("This report couldn’t be shown");
    await expect(heading).toBeFocused();
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toBeVisible();
    expect(bannedWordsIn(await page.locator("main").innerText(), true)).toEqual([]);

    // Trying again starts the viewer afresh, ready for another file.
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: "Open a report" })).toBeVisible();
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "reveal.json",
      mimeType: "application/json",
      buffer: Buffer.from(fixtureBytes("reveal.json")),
    });
    await expect(page.locator("#report-heading")).toHaveText("Reveal on scroll");
  });

  test("says it is reading while the files are read, then shows the report", async ({ page }) => {
    // Hold every file read until the test lets it go, so the reading state can be seen.
    await page.addInitScript(() => {
      const read = Blob.prototype.arrayBuffer;
      let release: () => void = () => {};
      const held = new Promise<void>((resolve) => (release = resolve));
      Object.assign(window, { releaseReads: () => release() });
      Blob.prototype.arrayBuffer = async function (this: Blob) {
        await held;
        return read.call(this);
      };
    });
    await page.goto("/view/");
    const panel = page.locator(".open-panel");
    await expect(panel).not.toHaveAttribute("aria-busy");
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "reveal.json",
      mimeType: "application/json",
      buffer: Buffer.from(fixtureBytes("reveal.json")),
    });
    await expect(panel.getByRole("status")).toHaveText("Reading files…");
    await expect(panel).toHaveAttribute("aria-busy", "true");

    await page.evaluate(() => (window as unknown as { releaseReads: () => void }).releaseReads());
    await expect(page.locator("#report-heading")).toHaveText("Reveal on scroll");
    await expect(page.locator(".open-panel")).not.toHaveAttribute("aria-busy");
    await expect(page.locator(".open-panel").getByRole("status")).toHaveText("");
  });

  test("keeps the drop zone marked while a drag moves over the parts inside it", async ({ page }) => {
    await page.goto("/view/");
    const zone = page.locator(".drop-zone");
    // What the browser sends as a drag comes in over the zone, then over the hint inside it,
    // then leaves: entering the hint is a dragleave on the zone, which must not unmark it.
    const drag = (type: string, target: string, related: string | null) =>
      page.evaluate(
        ([kind, on, from]) => {
          const element = document.querySelector(on)!;
          const relatedTarget = from === null ? null : document.querySelector(from);
          element.dispatchEvent(
            new DragEvent(kind, { bubbles: true, cancelable: true, relatedTarget, dataTransfer: new DataTransfer() }),
          );
        },
        [type, target, related] as const,
      );
    await drag("dragenter", ".drop-zone", null);
    await drag("dragover", ".drop-zone", null);
    await expect(zone).toHaveClass(/dragging/);
    await drag("dragenter", ".drop-hint", ".drop-zone");
    await drag("dragleave", ".drop-zone", ".drop-hint");
    await expect(zone).toHaveClass(/dragging/);
    await drag("dragover", ".drop-hint", null);
    await drag("dragleave", ".drop-hint", null);
    await expect(zone).not.toHaveClass(/dragging/);
  });
});

test.describe("built pages", () => {
  function htmlFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) return htmlFiles(path);
      return name.endsWith(".html") ? [path] : [];
    });
  }

  test("never show a verdict, a score or a percentage", () => {
    const files = htmlFiles(OUT);
    expect(files.length).toBeGreaterThanOrEqual(3);
    for (const file of files) {
      // Visible text only: drop scripts, styles and tags.
      const text = readFileSync(file, "utf-8")
        .replace(/<script[\s\S]*?<\/script>/gi, " ")
        .replace(/<style[\s\S]*?<\/style>/gi, " ")
        .replace(/<[^>]+>/g, "\n")
        .replace(/&#x27;|&#39;/g, "'")
        .replace(/&amp;/g, "&");
      expect(bannedWordsIn(text, true), file).toEqual([]);
    }
  });
});
