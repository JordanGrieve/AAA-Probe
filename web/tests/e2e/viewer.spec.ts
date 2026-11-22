// The built viewer in a real browser, with the engine's real reports from web/fixtures/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { strToU8, zipSync } from "fflate";
import { findingKey, type AnyFinding } from "../../src/lib/finding-key";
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

async function showPage(page: Page, title: string) {
  await page.getByRole("navigation", { name: /Pages/ }).getByRole("button", { name: title, exact: true }).click();
  await expect(page.getByRole("heading", { level: 2, name: `Report: ${title}` })).toBeVisible();
}

test.describe("viewer start page", () => {
  test("says nothing is uploaded, and has its landmarks", async ({ page }) => {
    await page.goto("/view/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Probe report viewer");
    await expect(page.getByRole("main")).toContainText("nothing is uploaded");
    await expect(page.getByRole("contentinfo")).toContainText("nothing you open is uploaded");
    await expect(page.getByRole("banner")).toBeVisible();
    await expect(page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Open a report" })).toHaveAttribute(
      "href",
      "/view/",
    );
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
      "a:Probe",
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
    await expect(page.locator("#report-heading")).toHaveText("Report: Fix groups fixture");

    // Then the print button, the links to each part of the report, each chart's table (and the
    // coverage chart's link to the full table), and on to the first group's list of members,
    // which opens with Enter, and its copy button.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: "Print or save as PDF" })).toBeFocused();
    const nav = page.getByRole("navigation", { name: "In this report" });
    for (const name of ["At a glance", "How the page was scanned", "What to fix first", "Findings", "Coverage"]) {
      await page.keyboard.press("Tab");
      await expect(nav.getByRole("link", { name })).toBeFocused();
    }
    const charts = page.locator("#at-a-glance");
    for (const title of ["What was measured", "Failures by WCAG level", "Failures by WCAG principle", "Fixes that clear the most failures"]) {
      await page.keyboard.press("Tab");
      await expect(charts.locator("summary", { hasText: `Table: ${title}` })).toBeFocused();
    }
    await page.keyboard.press("Tab");
    await expect(charts.getByRole("link", { name: "The coverage table" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(charts.locator("summary", { hasText: "Table: Coverage of WCAG 2.2 criteria" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("details.members summary").first()).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("details.members").first()).toHaveAttribute("open", "");
    await page.keyboard.press("Tab");
    await expect(page.getByRole("button", { name: /^Copy CSS, AAA colour for #9397ab$/ })).toBeFocused();
  });
});

test.describe("example report", () => {
  test("lists the bundled pages and shows the overview of the first", async ({ page }) => {
    await page.goto("/example/");
    const list = page.getByRole("navigation", { name: /Pages/ });
    await expect(list.getByRole("button")).toHaveText([
      "Fix groups fixture",
      "Audit fixture",
      "axe fixture",
      "Reveal on scroll",
    ]);
    await expect(list.getByRole("button", { name: "Fix groups fixture" })).toHaveAttribute("aria-current", "true");
    const report = fixtureJson("fix-groups");
    await expect(page.locator(".notice")).toHaveText(report.notice);
    // The counts live in the "What was measured" chart, once; no second set of count cards.
    await expect(page.locator(".count-card")).toHaveCount(0);
    await expect(page.getByTestId("chart-measured").locator(".measured-detail li")).toHaveText([
      /^Failed: 15 pieces of text below the contrast required, and 0 elements failing an axe-core rule\.$/,
      /^Needs a human: 0 pieces of text whose contrast a person must judge, and 0 elements axe-core couldn.t decide\.$/,
      /^Not tested: 0 pieces of text the contrast check skipped, each with a reason\.$/,
    ]);
  });

  test("has a page per example, opening on that report", async ({ page }) => {
    for (const [name, title] of [
      ["fix-groups", "Fix groups fixture"],
      ["audit", "Audit fixture"],
      ["axe", "axe fixture"],
      ["reveal", "Reveal on scroll"],
    ]) {
      await page.goto(`/example/${name}/`);
      await expect(page.locator("#report-heading"), name).toHaveText(`Report: ${title}`);
    }
  });

  test("shows each fix group, in the engine's order, with its colours and counts", async ({ page }) => {
    await page.goto("/example/");
    const report = fixtureJson("fix-groups");
    const items = page.locator(".fix-group");
    await expect(items).toHaveCount(report.fixGroups.length);
    for (const [i, group] of report.fixGroups.entries()) {
      const item = items.nth(i);
      await expect(item).toHaveAttribute("data-group-id", group.id);
      await expect(item.locator(".fix-meta")).toContainText(`${group.count} failures`);
      for (const fix of group.contrast?.fixes ?? []) {
        await expect(item.locator("h4")).toContainText(fix.colour);
        await expect(item.locator("code").first()).toHaveText(`color: ${fix.colour};`);
      }
    }
    await expect(items.nth(0).locator("h4")).toHaveText("Text in #777777: no single replacement colour");
    await expect(items.nth(0).locator(".unavailable")).toHaveText(/^No shared AA or AAA colour\. No one colour works/);
    await expect(items.nth(1).locator("h4")).toHaveText("Change text colour #9397ab to #abb0c4 (AAA)");
    await expect(items.nth(1)).toContainText("the lowest contrast was 7.04:1");
    await expect(items.nth(3).locator(".unavailable")).toContainText("No shared AAA colour. A shared colour was computed");
  });

  test("draws each swatch in the report's colours, with the colours written beside it", async ({ page }) => {
    await page.goto("/example/");
    const group = page.locator('[data-group-id="contrast-9397ab-aaa"]');
    const now = group.locator('[data-role="now"] canvas').first();
    const fix = group.locator('[data-role="fix"] canvas').first();
    // The chip at the left is solid ink; the corner is the ground.
    expect(await canvasPixel(now, 22, 24)).toBe("#9397ab");
    expect(await canvasPixel(now, 2, 2)).toBe("#151825");
    expect(await canvasPixel(fix, 22, 24)).toBe("#abb0c4");
    expect(await canvasPixel(fix, 2, 2)).toBe("#151825");
    await expect(group.locator('[data-role="now"] .swatch-label').first()).toHaveText("Now: #9397ab on #151825: 6.10:1");
    await expect(group.locator('[data-role="fix"] .swatch-label').first()).toHaveText("AAA fix: #abb0c4 on #151825");
  });

  test("outlines a finding's box on the screenshot crop", async ({ page }) => {
    await page.goto("/example/");
    await showPage(page, "Audit fixture");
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
      // The whole screenshot is laid out scaled; the outline must sit on the box at that scale.
      const scale = image!.width / evidence!.width;
      expect(outline!.x).toBeCloseTo(image!.x + box!.x * scale, 0);
      expect(outline!.y).toBeCloseTo(image!.y + box!.y * scale, 0);
      expect(outline!.width).toBeCloseTo(box!.width * scale, 0);
      expect(outline!.height).toBeCloseTo(box!.height * scale, 0);
      await expect(item.locator(".crop-image")).toHaveJSProperty("complete", true);
      expect(await item.locator(".crop-image").evaluate((img) => (img as HTMLImageElement).naturalWidth)).toBe(evidence!.width);
    }
  });

  test("says why there is no crop for an element with no box", async ({ page }) => {
    await page.goto("/example/");
    await showPage(page, "axe fixture");
    const framed = page.locator(".finding", { has: page.locator("code", { hasText: "iframe >>> frame >>> #framed" }) });
    await expect(framed.locator(".crop")).toHaveCount(0);
    await expect(framed.locator(".crop-note")).toContainText("No crop: this element has no place on the screenshot");
  });

  test("fits a 320px-wide window (400% zoom) without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/example/");
    for (const title of ["Fix groups fixture", "Audit fixture", "axe fixture", "Reveal on scroll"]) {
      await showPage(page, title);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(width, title).toBeLessThanOrEqual(320);
    }
  });

  test("copies the CSS fix line", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/example/");
    await page.getByRole("button", { name: "Copy CSS, AAA colour for #9397ab" }).click();
    await expect(page.locator('[data-group-id="contrast-9397ab-aaa"] .copy-status')).toHaveText("Copied.");
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe("color: #abb0c4;");
  });

  test("never shows a verdict, a score or a percentage", async ({ page }) => {
    await page.goto("/example/");
    for (const title of ["Fix groups fixture", "Audit fixture", "axe fixture", "Reveal on scroll"]) {
      await showPage(page, title);
      expect(bannedWordsIn(await page.locator("body").innerText(), true), title).toEqual([]);
    }
  });
});

test.describe("opening files", () => {
  test("opens the GitHub Action's zip, with its pages and screenshots", async ({ page }) => {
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
    await expect(row(page, audit.failed[0]!).locator(".crop-image")).toBeVisible();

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
    await expect(page.locator("#report-heading")).toHaveText("Report: Reveal on scroll");
    await expect(page.locator(".report .problem").first()).toContainText("names its screenshot reveal.jpg");
    await expect(row(page, fixtureJson("reveal").failed[0]!).locator(".crop-note")).toHaveText(/No crop: the screenshot \(reveal\.jpg\) wasn.t opened/);
  });

  test("refuses a report from a newer Probe with a clear message", async ({ page }) => {
    await page.goto("/view/");
    const newer = { ...fixtureJson("reveal"), schemaVersion: 2 };
    await page.getByLabel("Choose report files or a .zip").setInputFiles({
      name: "page-001.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify(newer)),
    });
    await expect(page.locator(".report .problem")).toContainText(
      "This report was made by a newer Probe (report format 2). This viewer reads format 1",
    );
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
