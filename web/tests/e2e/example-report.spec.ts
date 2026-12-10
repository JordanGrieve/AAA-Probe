// The built example reports in a real browser, with the engine's real reports from web/fixtures/.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { SWATCH_CHIP, SWATCH_HEIGHT, SWATCH_WIDTH } from "../../src/components/Swatch";
import { cropFor } from "../../src/lib/crop";
import { findingAnchor, findingKey, type AnyFinding } from "../../src/lib/finding-key";
import { fixtureJson } from "../fixtures";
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

test.describe("example report", () => {
  test("shows one example under an introduction, with nothing to choose between", async ({ page }) => {
    await page.goto("/example/");
    // The introduction holds the page's h1; the report's title is one line under it.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("See what a scan shows");
    await expect(page.locator("#report-heading")).toHaveText("Demo page");
    expect(await page.locator("#report-heading").evaluate((el) => el.tagName)).toBe("H2");
    const intro = page.getByRole("region", { name: "See what a scan shows" });
    await expect(intro.getByRole("link", { name: "Scan your own page" })).toHaveAttribute("href", "/#scan-url");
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
  });

  test("every control of the report can be reached and used from the keyboard", async ({ page }) => {
    await page.goto("/example/fix-groups/");
    await page.locator("#report-heading").focus();
    // The header's buttons, the report's tabs (with their counts), each chart's controls in card
    // order, and the prompt for an agent; then the fix groups, once their tab is chosen.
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
    const agent = page.locator(".agent-prompt");
    const steps: [string, Locator][] = [
      ["what each count", charts.locator("summary", { hasText: "What each count is made of" })],
      ["coverage link", charts.getByRole("link", { name: "The coverage table" })],
      ["fix-first link", charts.getByRole("link", { name: "What to fix first" })],
      ["download", agent.getByRole("button", { name: "Download accessibility-fixes.md" })],
      ["copy", agent.getByRole("button", { name: "Copy prompt, for your agent" })],
      ["show", agent.getByRole("button", { name: "Show the prompt" })],
    ];
    for (const [what, target] of steps) {
      await page.keyboard.press("Tab");
      await expect(target, what).toBeFocused();
    }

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
    // One button across the bar opens the links, one per row, every one inside the window and tall
    // enough to tap (report-layout.spec.ts has the rest of the bar's layouts).
    const bar = page.getByRole("navigation", { name: "In this report" });
    await expect(bar.getByRole("link")).toHaveCount(0);
    await bar.getByRole("button", { name: /Sections$/ }).click();
    const boxes = await bar
      .getByRole("link")
      .evaluateAll((all) => all.map((a) => a.getBoundingClientRect().toJSON() as DOMRect));
    expect(boxes).toHaveLength(9);
    for (const [i, box] of boxes.entries()) {
      expect(box.height, `link ${i}`).toBeGreaterThanOrEqual(52);
      expect(box.left, `link ${i}`).toBeGreaterThanOrEqual(0);
      expect(box.right, `link ${i}`).toBeLessThanOrEqual(320);
    }
    expect(new Set(boxes.map((b) => Math.round(b.left))).size).toBe(1);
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

test.describe("the prompt for an agent", () => {
  test("downloads the report's problems as a Markdown file, named for it", async ({ page }) => {
    await page.goto("/example/fix-groups/");
    const agent = page.locator(".agent-prompt");
    await expect(agent.getByRole("heading", { level: 3 })).toHaveText("Give this to your agent");
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      agent.getByRole("button", { name: "Download accessibility-fixes.md" }).click(),
    ]);
    expect(download.suggestedFilename()).toBe("accessibility-fixes.md");
    const text = readFileSync(await download.path(), "utf-8");
    // The title is the page's own text, so its colon is escaped: it can't start Markdown of its own.
    expect(text.split("\n")[0]).toBe("# Fix the accessibility problems found on Demo page\\: shared colours");
    expect(text).toContain("## Failed (15)");
    expect(text).toContain("## Needs a human (2)");
    await expect(agent.locator("p[role=status]")).toHaveText("Downloaded accessibility-fixes.md.");
  });

  test("copies the same prompt, and shows it only when asked", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/example/fix-groups/");
    const agent = page.locator(".agent-prompt");
    await expect(agent.locator("pre")).toHaveCount(0);
    await agent.getByRole("button", { name: "Copy prompt, for your agent", exact: true }).click();
    // The button shows it, as Copy link does: a tick and "Copied", and a hidden status. Its name
    // follows the visible words (WCAG 2.5.3: a voice user says "click Copied").
    const copy = agent.getByRole("button", { name: "Copied, for your agent", exact: true });
    await expect(copy).toHaveText("Copied");
    await expect(copy.locator("svg.copied-tick")).toBeVisible();
    await expect(copy).toHaveClass(/button-copied/);
    await expect(agent.locator(".copy [role=status]")).toHaveText("Prompt copied.");
    // Windows' clipboard hands text back with \r\n line ends.
    const copied = (await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n");
    expect(copied.startsWith("# Fix the accessibility problems found on Demo page\\: shared colours\n")).toBe(true);

    // A disclosure: the button says whether the prompt is open, and names what it opens.
    const show = agent.getByRole("button", { name: "Show the prompt" });
    await expect(show).toHaveAttribute("aria-expanded", "false");
    await show.click();
    await expect(show).toHaveAttribute("aria-expanded", "true");
    await expect(agent.locator("pre")).toBeVisible();
    expect(await agent.locator("pre").textContent()).toBe(copied);
    const opened = page.locator(`[id="${await show.getAttribute("aria-controls")}"]`);
    await expect(opened.locator("pre")).toBeVisible();
    await show.click();
    await expect(show).toHaveAttribute("aria-expanded", "false");
    await expect(agent.locator("pre")).toBeHidden();
  });

  test("fits a 320px-wide window, the prompt open, without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/example/fix-groups/");
    await page.locator(".agent-prompt").getByRole("button", { name: "Show the prompt" }).click();
    await expect(page.locator(".agent-prompt pre")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  /** Download, Copy prompt and Show the prompt, where each is drawn. */
  const promptButtons = (page: Page) =>
    page
      .locator(".agent-prompt")
      .getByRole("button")
      .evaluateAll((els) =>
        els.map((el) => {
          const { left, top, width, height } = el.getBoundingClientRect();
          return { left, top, width, height };
        }),
      );

  // In the site's font, and in a wider one: a tablet's own font (or CI's Linux one) sets the
  // words wider than Segoe UI does, and the line has to hold all the same.
  for (const [width, font] of [
    [1280, ""],
    [820, ""],
    [768, ""],
    [768, 'Verdana, "DejaVu Sans", sans-serif'],
  ] as const) {
    test(`at ${width}px wide (a desktop or tablet)${font ? ", in a wide font" : ""}, its three buttons are on one line`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1000 });
      await page.goto("/example/fix-groups/");
      if (font) await page.locator(".agent-prompt").evaluate((card, f) => (card.style.fontFamily = f), font);
      const [download, copy, show] = await promptButtons(page);
      expect(show).toBeDefined();
      for (const box of [copy!, show!]) expect(box.top).toBe(download!.top);
      expect(download!.left).toBeLessThan(copy!.left);
      expect(copy!.left).toBeLessThan(show!.left);
    });
  }

  test("on a phone, Download and Copy prompt share a line of one size, and Show the prompt is the width of both below", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/example/fix-groups/");
    const [download, copy, show] = await promptButtons(page);
    expect(show).toBeDefined();
    expect(copy!.top).toBe(download!.top);
    expect(copy!.height).toBe(download!.height);
    expect(Math.round(copy!.width)).toBe(Math.round(download!.width));
    expect(show!.top).toBeGreaterThan(download!.top + download!.height);
    expect(show!.left).toBe(download!.left);
    expect(Math.round(show!.left + show!.width)).toBe(Math.round(copy!.left + copy!.width));
  });

  test("isn't printed: the printout has the findings themselves", async ({ page }) => {
    await page.goto("/example/fix-groups/");
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".agent-prompt")).toBeHidden();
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
