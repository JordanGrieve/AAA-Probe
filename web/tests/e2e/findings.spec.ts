// The findings tabs, filters, finding detail, not-tested and coverage views, and printing, on
// the built viewer with the engine's real reports.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { coverageSummary } from "../../src/lib/coverage";
import { findingAnchor, findingKey, type AnyFinding } from "../../src/lib/finding-key";
import { entriesFor } from "../../src/lib/findings";
import { findingMarkdown, githubIssue } from "../../src/lib/markdown";
import { TAB_HEADINGS } from "../../src/lib/url-state";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

function row(page: Page, finding: AnyFinding): Locator {
  return page.locator(`.finding[data-key=${JSON.stringify(findingKey(finding))}]`);
}

const tabs = (page: Page) => page.getByRole("navigation", { name: "In this report" });
const detailHeading = (page: Page) => page.locator("section.detail h2.detail-heading");
/** The clipboard as text; Windows turns line breaks into CRLF on the way in. */
const clipboard = async (page: Page) =>
  (await page.evaluate(() => navigator.clipboard.readText())).replaceAll("\r\n", "\n");

test.describe("findings tabs", () => {
  test("are links to each list, the one showing marked, each a tab stop, kept in the address", async ({ page }) => {
    await page.goto("/example/audit/");
    const nav = tabs(page);
    const failed = nav.getByRole("link", { name: /^Failed/ });
    const human = nav.getByRole("link", { name: /^Needs a human/ });
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
    await expect(nav.getByRole("link", { name: "Overview" })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#panel-failed")).toBeHidden();

    await failed.click();
    await expect(page).toHaveURL(/\/example\/audit\/\?tab=failed$/);
    await expect(failed).toHaveAttribute("aria-current", "page");
    await expect(nav.locator("[aria-current]")).toHaveCount(1);
    await expect(failed).toBeFocused();
    await expect(page.locator("#panel-failed")).toBeVisible();
    await expect(page.locator("#findings-heading")).toHaveText("Failed");

    // Each tab is its own tab stop, and Enter follows it, as any link.
    await page.keyboard.press("Tab");
    await expect(human).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\?tab=needs-human$/);
    await expect(human).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#panel-needs-human")).toBeVisible();
    await expect(page.locator("#panel-failed")).toBeHidden();
    // Said once: one live region speaks for the list that shows, with how many show.
    await expect(page.getByRole("status").filter({ hasText: /Needs a human/ })).toHaveText([
      "Needs a human: showing all 4.",
    ]);
  });

  test("each row is one link: a sample, the text and its element, measured against required, the level", async ({
    page,
  }) => {
    await page.goto("/example/audit/?tab=failed");
    const grey = fixtureJson("audit").failed[0]!;
    const item = row(page, grey);
    const link = item.getByRole("link");
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAttribute("href", `#${findingAnchor(grey)}`);
    await expect(item.locator(".finding-name")).toHaveText("“Grey 777”");
    await expect(item.locator(".finding-kind")).toHaveText("Paragraph · text contrast");
    await expect(item.locator(".finding-value")).toHaveText("4.47:1");
    await expect(item.locator(".finding-against")).toHaveText("needs 4.5:1 (1.4.3)");
    // The level, in words: "Level" is said to screen readers before it.
    await expect(item.getByText("Level AA", { exact: true })).toBeVisible();
    // The sample is a picture of the colours (a canvas), not page text in a failing colour.
    await expect(item.locator(".finding-tile canvas")).toHaveAttribute("data-ink", grey.ink);
    // Nothing else in the row to press: the problem, evidence, code and crop are in the detail.
    await expect(item.locator("button:visible, summary:visible")).toHaveCount(0);
    await expect(item.locator(".finding-print")).toBeHidden();
  });

  test("each row prints the plain-language problem, who it affects, the evidence and a crop", async ({ page }) => {
    await page.goto("/example/audit/");
    await page.emulateMedia({ media: "print" });
    const grey = fixtureJson("audit").failed[0]!;
    const item = row(page, grey);
    await expect(item.locator(".finding-name")).toHaveText("“Grey 777”");
    await expect(item).toContainText(grey.about.summary);
    await expect(item).toContainText(`Affects ${grey.about.affects}.`);
    await expect(item).toContainText(
      "The contrast is 4.47:1. For text of this size, WCAG asks for at least 4.5:1 at AA",
    );
    // Colours by name, with the exact value for developers (lib/words.ts colourWords).
    await expect(item).toContainText("Text grey (#777777) on background white (#ffffff)");
    // The element in words first; the selector waits behind "Show code".
    await expect(item.locator(".element-words")).toHaveText("Element: paragraph “Grey 777”");
    await expect(item.locator(".show-code .selector")).toHaveText(grey.selector);
    await expect(item.locator(".crop-image")).toBeVisible();
  });
});

test.describe("filters", () => {
  test("filter by owner, show and announce the count, and put the filter in the address", async ({ page }) => {
    await page.goto("/example/axe/?tab=failed");
    const report = fixtureJson("axe");
    const status = page.locator("#findings .filter-status");
    await expect(status).toHaveText("Failed: showing all 5.");

    await page.getByLabel("Usually fixed by").selectOption("content");
    await expect(page).toHaveURL(/\?owner=content$/);
    await expect(status).toHaveText("Failed: showing 4 of 5. Filtered to fixed by content.");
    // Announced once, by the report's one live region.
    await expect(page.getByRole("status").filter({ hasText: /^Failed: showing/ })).toHaveText([
      "Failed: showing 4 of 5. Filtered to fixed by content.",
    ]);
    // The tabs keep the report's totals; the line above says how many show.
    await expect(tabs(page).getByRole("link", { name: /^Failed/ })).toHaveText("Failed5");
    // The contrast finding is design's; it is hidden, and the axe-core rows show.
    await expect(row(page, report.failed[0]!)).toBeHidden();
    for (const finding of report.axe!.failed) {
      await expect(row(page, finding)).toBeVisible();
    }

    await page.getByLabel("Usually fixed by").selectOption("design");
    await expect(page).toHaveURL(/\?owner=design$/);
    await expect(row(page, report.failed[0]!)).toBeVisible();
    await expect(row(page, report.axe!.failed[0]!)).toBeHidden();

    await page.getByRole("button", { name: "Clear the filters" }).click();
    await expect(page).toHaveURL(/\/example\/axe\/\?tab=failed$/);
    await expect(status).toHaveText("Failed: showing all 5.");
  });

  test("each set of filters is one group, named by its legend, and not a landmark of its own", async ({ page }) => {
    for (const [path, name, selects] of [
      ["/example/axe/?tab=failed", "Filter the findings", ["WCAG level", "Usually fixed by", "Rule", "Found by"]],
      ["/example/audit/?tab=coverage", "Filter the criteria", ["Status", "WCAG level"]],
    ] as const) {
      await page.goto(path);
      const group = page.getByRole("group", { name, exact: true });
      await expect(group, path).toBeVisible();
      await expect(group.getByRole("combobox")).toHaveCount(selects.length);
      for (const label of selects)
        await expect(group.getByRole("combobox", { name: label, exact: true })).toBeVisible();
      await expect(group.getByRole("button", { name: "Clear the filters" })).toBeVisible();
      // Named once: by the legend, not by the form around it as well (said twice on the way in).
      await expect(page.getByRole("form", { name, exact: true })).toHaveCount(0);
    }
  });

  test("Clear the filters stays in the filter row, switched off until there is something to clear", async ({
    page,
  }) => {
    await page.goto("/example/axe/?tab=failed");
    const clear = page.getByRole("group", { name: "Filter the findings" }).getByRole("button", {
      name: "Clear the filters",
    });
    await expect(clear).toBeVisible();
    await expect(clear).toHaveAttribute("aria-disabled", "true");
    // Choosing a filter doesn't move the list under the filters (someone may be arrowing through a select).
    const list = page.locator("#panel-failed .findings-list");
    // Its place on the page, not in the window: clicking scrolls the window when the button is
    // near its edge (CI's wider fonts put it there), which is not the list moving.
    const pageY = () => list.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);
    const before = await pageY();
    await page.getByLabel("Usually fixed by").selectOption("content");
    await expect(clear).not.toHaveAttribute("aria-disabled");
    expect(await pageY()).toBe(before);

    // Used, it stays where it is with focus on it, switched off again.
    await clear.click();
    await expect(page).toHaveURL(/\?tab=failed$/);
    await expect(clear).toBeFocused();
    await expect(clear).toHaveAttribute("aria-disabled", "true");
    expect(await pageY()).toBe(before);
    // Pressed while switched off, it does nothing.
    await clear.press("Enter");
    await expect(clear).toBeFocused();
    await expect(page).toHaveURL(/\?tab=failed$/);

    // The coverage table's filters have one too.
    await page.goto("/example/audit/?tab=coverage");
    const clearCoverage = page.getByRole("group", { name: "Filter the criteria" }).getByRole("button", {
      name: "Clear the filters",
    });
    await expect(clearCoverage).toHaveAttribute("aria-disabled", "true");
    await page.locator("#coverage-level").selectOption("A");
    await expect(page).toHaveURL(/clevel=A/);
    await clearCoverage.click();
    await expect(page.locator("#coverage-level")).toHaveValue("");
    await expect(clearCoverage).toBeFocused();
    await expect(clearCoverage).toHaveAttribute("aria-disabled", "true");
  });

  test("at 700px wide each filter shows the whole of its chosen option", async ({ page }) => {
    await page.setViewportSize({ width: 700, height: 900 });
    for (const path of ["/example/axe/?tab=failed", "/example/audit/?tab=coverage"]) {
      await page.goto(path);
      const selects = page.locator(".filter-fields select:visible");
      await expect(selects.first()).toBeVisible();
      expect(await selects.count()).toBeGreaterThan(1);
      for (const select of await selects.all()) {
        const fit = await select.evaluate((el: HTMLSelectElement) => {
          const style = getComputedStyle(el);
          const context = document.createElement("canvas").getContext("2d")!;
          context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const text = el.selectedOptions[0]?.text ?? "";
          const room = el.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
          return { text, width: Math.ceil(context.measureText(text).width), room };
        });
        expect(fit.width, `${path}: "${fit.text}"`).toBeLessThanOrEqual(fit.room);
      }
    }
  });

  test("a shared link opens with its tab and filters", async ({ page }) => {
    const report = fixtureJson("axe");
    await page.goto("/example/axe/?tab=failed&level=A&rule=image-alt&probe=axe");
    await expect(page.getByLabel("WCAG level", { exact: true }).first()).toHaveValue("A");
    await expect(page.getByLabel("Rule", { exact: true })).toHaveValue("image-alt");
    await expect(page.getByLabel("Found by")).toHaveValue("axe");
    await expect(page.locator("#findings .filter-status")).toHaveText(
      "Failed: showing 2 of 5. Filtered to level A only, rule image-alt, found by axe-core.",
    );
    const images = report.axe!.failed.filter((f) => f.rule === "image-alt");
    for (const finding of images) await expect(row(page, finding)).toBeVisible();
    await expect(
      row(
        page,
        report.axe!.failed.find((f) => f.rule === "label")!,
      ),
    ).toBeHidden();

    await page.goto("/example/axe/?tab=needs-human&owner=design");
    await expect(tabs(page).getByRole("link", { name: /^Needs a human/ })).toHaveAttribute("aria-current", "page");
    await expect(page.locator("#panel-needs-human")).toContainText("None of these match the filters.");
  });
});

test.describe("finding detail", () => {
  test("a deep link opens the right finding, with focus on its heading", async ({ page }) => {
    const report = fixtureJson("audit");
    const target = report.failed[2]!;
    await page.goto(`/example/audit/#${findingAnchor(target)}`);
    const detail = page.locator("section.detail");
    await expect(detail).toHaveAttribute("data-key", findingKey(target));
    await expect(detailHeading(page)).toBeFocused();
    await expect(detailHeading(page)).toContainText(`“${target.text}”`);
    await expect(page.getByTestId("report-body")).toBeHidden();
    await expect(detail).toContainText(target.about.summary);
    await expect(detail).toContainText("Ground measured from pixels behind the text. Fix re-measured before showing.");
    for (const fix of target.fixes) {
      await expect(
        detail.getByRole("button", { name: `Copy CSS, ${fix.level} fix for “${target.text}”` }),
      ).toBeVisible();
    }
    await expect(detail.locator('[data-role="fix"] canvas')).toHaveCount(target.fixes.length);
  });

  test("opens from a row's link and goes back to it", async ({ page }) => {
    const report = fixtureJson("audit");
    const target = report.failed[1]!;
    await page.goto("/example/audit/?owner=design");
    const link = row(page, target).getByRole("link");
    await link.click();
    await expect(detailHeading(page)).toBeFocused();
    await expect(page.locator("section.detail")).toHaveAttribute("data-key", findingKey(target));
    // The filters stay in the address while the detail is open.
    expect(new URL(page.url()).search).toBe("?owner=design");

    await page.getByRole("link", { name: "Back to Failed" }).click();
    await expect(page.locator("section.detail")).toHaveCount(0);
    await expect(link).toBeFocused();
    await page.goBack();
    await expect(detailHeading(page)).toBeFocused();
  });

  test("closed over the Overview, with its row out of sight, gives focus to a heading that shows", async ({ page }) => {
    const report = fixtureJson("audit");
    await page.goto("/example/audit/");
    // Followed from somewhere that isn't its row: the report stays on the Overview under the detail.
    // Again until it opens: now and then the first change came too early to open it (seen once in six runs).
    await expect(async () => {
      await page.evaluate((anchor) => {
        window.location.hash = "";
        window.location.hash = anchor;
      }, findingAnchor(report.failed[0]!));
      await expect(detailHeading(page)).toBeFocused({ timeout: 2000 });
    }).toPass();
    await page.goBack();
    await expect(page.locator("section.detail")).toHaveCount(0);
    // Not the Overview's own heading, which is there for screen readers only: focus on it can't be seen.
    const glance = page.getByRole("heading", { name: "At a glance", exact: true });
    await expect(glance).toBeFocused();
    await expect(glance).toBeInViewport();
  });

  test("each view's heading that takes focus can be seen, with its view showing", async ({ page }) => {
    for (const [tab, id] of Object.entries(TAB_HEADINGS)) {
      await page.goto(`/example/audit/?tab=${tab}`);
      const heading = page.getByRole("heading").and(page.locator(`[id="${id}"]`));
      await expect(heading, tab).toBeVisible();
      await expect(heading, tab).toHaveAttribute("tabindex", "-1");
      const box = await heading.boundingBox();
      expect(box?.width ?? 0, tab).toBeGreaterThan(1);
      expect(box?.height ?? 0, tab).toBeGreaterThan(1);
    }
  });

  test("opened from far down the list, shows its Back link clear of the sticky bars", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    const report = fixtureJson("audit");
    await page.goto("/example/audit/?tab=failed");
    await row(page, report.failed[report.failed.length - 1]!)
      .getByRole("link")
      .click();
    await expect(detailHeading(page)).toBeFocused();
    const back = page.getByRole("link", { name: "Back to Failed" });
    await expect(back).toBeInViewport();
    const backTop = (await back.boundingBox())!.y;
    const barBottom = await page.locator(".report-tabs").evaluate((el) => el.getBoundingClientRect().bottom);
    expect(backTop).toBeGreaterThanOrEqual(barBottom);
  });

  test("explains a needs-a-human contrast item, with worst and best ratios", async ({ page }) => {
    const review = fixtureJson("audit").needsHuman.find((r) => r.reason === "non-uniform-ground")!;
    await page.goto(`/example/audit/#${findingAnchor(review)}`);
    const detail = page.locator("section.detail");
    await expect(detail.getByRole("heading", { name: "Why automated checks couldn’t decide" })).toBeVisible();
    await expect(detail).toContainText("Worst contrast1.05:1");
    await expect(detail).toContainText("Best contrast19.43:1");
    await expect(detail.getByRole("heading", { name: "What a person should look at" })).toBeVisible();
  });

  test("shows axe-core's messages, the HTML as text and the rule's page", async ({ page }) => {
    const finding = fixtureJson("axe").axe!.failed.find((f) => f.rule === "button-name")!;
    await page.goto(`/example/axe/#${findingAnchor(finding)}`);
    const detail = page.locator("section.detail");
    await expect(detail.locator("pre.code-block")).toHaveText(finding.html);
    // Escaped: the markup is shown, not made into a button.
    await expect(detail.locator("pre.code-block button")).toHaveCount(0);
    for (const message of finding.messages) await expect(detail).toContainText(message);
    await expect(detail.getByRole("link", { name: /axe-core’s page about button-name/ })).toHaveAttribute(
      "href",
      finding.helpUrl,
    );
  });

  test("is written for people: colours in words, the element first, code behind Show code", async ({ page }) => {
    const faded = fixtureJson("audit").needsHuman.find((f) => f.ink === "#ffffff80")!;
    await page.goto(`/example/audit/#${findingAnchor(faded)}`);
    const detail = page.locator("section.detail");
    // One way of writing a see-through colour across the panel, never the raw 8-digit hex.
    await expect(detail).toContainText("Text colour white (#ffffff) at opacity 0.50, about half see-through");
    expect(await detail.innerText()).not.toContain("#ffffff80");
    expect(bannedWordsIn(await detail.innerText(), true)).toEqual([]);
    await expect(detail.locator(".element-words")).toHaveText("Element: paragraph “Faded card”");
    await expect(detail.locator(".show-code")).not.toHaveAttribute("open");
    // The sample draws the page's own text, with its ratio and colours written beside it.
    await expect(detail.locator('[data-role="now"] .swatch-label')).toHaveText(
      "At the worst pixel: 2.19:1 Text white (#ffffff) at opacity 0.50, about half see-through on grey (#7e7e7e)",
    );
  });

  test("enlarges the crop around a small element, keeping its outline on it", async ({ page }) => {
    const button = fixtureJson("axe").axe!.failed.find((f) => f.rule === "button-name")!;
    await page.goto(`/example/axe/#${findingAnchor(button)}`);
    const detail = page.locator("section.detail");
    await expect(detail.locator(".element-words")).toHaveText("Element: button with no text");
    const frame = await detail.locator(".crop-frame").boundingBox();
    const outline = await detail.getByTestId("crop-outline").boundingBox();
    // The 16 by 6 button is shown at least twice its size, in a crop wider than its 240px view.
    expect(frame!.width).toBeGreaterThan(480);
    expect(outline!.width).toBeGreaterThanOrEqual(32);
    await expect(detail.locator("figcaption")).toContainText("shown enlarged");
    // The outline is the page's mark colour, at least 3:1 on white, with a white ring around it.
    const ring = await detail.getByTestId("crop-outline").evaluate((el) => getComputedStyle(el).outlineColor);
    expect(contrast(ring, "rgb(255, 255, 255)")).toBeGreaterThanOrEqual(3);
  });

  test("a link to a finding on an example's page opens that finding", async ({ page }) => {
    const finding = fixtureJson("axe").axe!.needsHuman[0]!;
    await page.goto(`/example/axe/#${findingAnchor(finding)}`);
    await expect(page.locator("#report-heading")).toHaveText("Demo page: axe-core rules");
    await expect(page.locator("section.detail")).toHaveAttribute("data-key", findingKey(finding));
  });

  test("every finding link in the self-audit (.github/scripts/self-audit-urls.txt) still opens a finding", async ({
    page,
  }) => {
    const urls = readFileSync(
      fileURLToPath(new URL("../../../.github/scripts/self-audit-urls.txt", import.meta.url)),
      "utf-8",
    );
    const links = urls
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("http://127.0.0.1:8000/") && line.includes("#finding-"));
    expect(links.length).toBeGreaterThanOrEqual(6);
    for (const link of links) {
      await page.goto(link.replace("http://127.0.0.1:8000", ""));
      await expect(page.locator("section.detail"), link).toBeVisible();
    }
  });

  test("copies the finding as an issue and as Markdown", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const report = fixtureJson("audit");
    const entry = entriesFor(report).find((e) => e.state === "failed")!;
    const page_ = {
      url: report.target.finalUrl,
      title: "Demo page",
      scannedAt: report.target.scannedAt,
      notice: report.notice,
    };
    await page.goto(`/example/audit/#${entry.anchor}`);
    const detail = page.locator("section.detail");

    await detail.getByRole("button", { name: /^Copy as issue/ }).click();
    await expect(detail.locator(".share-buttons .copy-status").first()).toHaveText("Copied.");
    expect(await clipboard(page)).toBe(githubIssue(entry.item, page_));

    await detail.getByRole("button", { name: /^Copy as Markdown/ }).click();
    await expect(detail.locator(".share-buttons .copy-status").nth(1)).toHaveText("Copied.");
    expect(await clipboard(page)).toBe(findingMarkdown(entry.item, page_));
  });
});

test.describe("not tested", () => {
  test("groups items by reason and explains each reason", async ({ page }) => {
    await page.goto("/example/audit/?tab=not-tested");
    const panel = page.locator("#panel-not-tested");
    await expect(panel).toBeVisible();
    const group = panel.locator('[data-reason="hidden"]');
    await expect(group.getByRole("heading")).toHaveText("Hidden (1 item)");
    await expect(group).toContainText("Nothing is drawn on screen, so there is no contrast to measure.");
    await expect(group).toContainText("“Hidden”");
  });
});

test.describe("coverage", () => {
  test("leads with an honest summary and lists every criterion", async ({ page }) => {
    await page.goto("/example/audit/?tab=coverage");
    const coverage = fixtureJson("audit").coverage;
    const summary = coverageSummary(coverage);
    const section = page.locator("#coverage");
    await expect(section.locator(".coverage-summary")).toHaveText(
      `Automated checks looked at ${summary.looked} of ${summary.total} WCAG 2.2 criteria at least in part. The other ${summary.needPerson} need a person.`,
    );
    await expect(section.locator("tbody tr")).toHaveCount(coverage.criteria.length);
    const contrast = section.locator('tr[data-criterion="1.4.3"]');
    await expect(contrast).toContainText("Contrast (Minimum)");
    await expect(contrast).toContainText("WCAG Checker's contrast check: text-contrast");
    const counts = coverage.criteria.find((c) => c.criterion === "1.4.3")!;
    expect(counts.failed).toBeGreaterThan(0);
    await expect(contrast).toContainText(`${counts.failed} failed, ${counts.needsHuman} for a person to decide`);
    expect(bannedWordsIn(await section.innerText(), true)).toEqual([]);
  });

  test("filters by status and level, in the address", async ({ page }) => {
    await page.goto("/example/audit/?tab=coverage");
    const coverage = fixtureJson("audit").coverage;
    await page.getByLabel("Status").selectOption("not-checked");
    await expect(page).toHaveURL(/\?cstatus=not-checked$/);
    const rows = page.locator("#coverage tbody tr:visible");
    await expect(rows).toHaveCount(coverage.criteria.filter((c) => c.status === "not-checked").length);
    await page.locator("#coverage-level").selectOption("A");
    await expect(rows).toHaveCount(
      coverage.criteria.filter((c) => c.status === "not-checked" && c.level === "A").length,
    );
    await page.reload();
    await expect(rows).toHaveCount(
      coverage.criteria.filter((c) => c.status === "not-checked" && c.level === "A").length,
    );
  });
});

test.describe("print", () => {
  test("prints every tab's findings and the coverage table, without controls", async ({ page }) => {
    const report = fixtureJson("audit");
    // A tab, filters and coverage filters chosen on screen don't change what prints.
    await page.goto("/example/audit/?tab=not-tested&owner=development&cstatus=obsolete");
    await page.emulateMedia({ media: "print" });

    for (const tab of ["failed", "needs-human", "not-tested"]) {
      await expect(page.locator(`#panel-${tab}`), tab).toBeVisible();
    }
    for (const finding of [...report.failed, ...report.needsHuman, ...report.exempt]) {
      await expect(row(page, finding), finding.selector).toBeVisible();
    }
    await expect(page.locator("#panel-not-tested")).toContainText("“Hidden”");
    await expect(page.locator(".print-only").first()).toBeVisible();
    await expect(page.locator(".finding .crop-image").first()).toBeVisible();
    await expect(page.locator("#coverage tbody tr:visible")).toHaveCount(report.coverage.criteria.length);
    await expect(page.locator("#coverage .coverage-summary")).toBeVisible();
    await expect(page.locator(".report-notice")).toHaveText(report.notice);
    await expect(page.locator(".fix-groups, #fix-first-heading").first()).toBeVisible();
    // Every tab's view, the overview's charts too, and the whole header band, whatever tab showed.
    for (const part of [
      "#overview",
      "#fix-first",
      "#findings",
      "#coverage",
      "#at-a-glance",
      ".band-pills",
      ".band-source",
    ]) {
      await expect(page.locator(part), part).toBeVisible();
    }

    // No controls: buttons, selects, the tab bar, the filters and the viewer's own panels.
    for (const selector of [
      "button",
      "select",
      ".report-tabs",
      ".findings-tools",
      ".open-panel",
      ".page-list",
      ".site-header",
    ]) {
      await expect(page.locator(`${selector}:visible`), selector).toHaveCount(0);
    }
  });

  test("prints the address of links to other sites after them", async ({ page }) => {
    await page.goto("/example/axe/");
    await page.emulateMedia({ media: "print" });
    const links = page.locator(".report a[href^='http']");
    expect(await links.count()).toBeGreaterThan(0);
    const after = await links.evaluateAll((all) =>
      all.map((a) => ({ href: a.getAttribute("href"), content: getComputedStyle(a, "::after").content })),
    );
    for (const { href, content } of after) expect(content).toContain(`(${href})`);
    await page.emulateMedia({ media: "screen" });
    expect(await links.first().evaluate((a) => getComputedStyle(a, "::after").content)).toBe("none");
  });

  test("prints the whole report, not the detail, while a finding is open", async ({ page }) => {
    const target = fixtureJson("audit").failed[0]!;
    await page.goto(`/example/audit/#${findingAnchor(target)}`);
    await expect(page.locator("section.detail")).toBeVisible();
    await page.emulateMedia({ media: "print" });
    await expect(page.locator("section.detail")).toBeHidden();
    await expect(page.getByTestId("report-body")).toBeVisible();
    await expect(row(page, target)).toBeVisible();
  });

  test("Save as PDF makes a document of several sheets", async ({ page, browserName }, testInfo) => {
    test.skip(browserName !== "chromium", "page.pdf() is Chromium only");
    await page.goto("/example/audit/");
    await page.emulateMedia({ media: "print" });
    await expect(page.locator(".finding .crop-image").first()).toBeVisible();
    await page
      .locator(".crop-image")
      .evaluateAll((images) =>
        Promise.all(images.map((img) => (img as HTMLImageElement).decode().catch(() => undefined))),
      );
    const pdf = await page.pdf({ preferCSSPageSize: true, printBackground: true });
    const text = pdf.toString("latin1");
    expect(text.startsWith("%PDF-")).toBe(true);
    expect(pdf.length).toBeGreaterThan(100_000);
    const sheets = text.match(/\/Type\s*\/Page[^s]/g) ?? [];
    expect(sheets.length).toBeGreaterThanOrEqual(4);
    const out = process.env.PROBE_PDF_OUT ?? testInfo.outputPath("audit-report.pdf");
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, pdf);
  });
});
