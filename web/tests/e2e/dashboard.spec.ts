// The overview's five charts (components/Dashboard.tsx), on the built site with the engine's
// real reports. The numbers are checked against lib/charts.ts, which tests/unit/charts.test.ts
// checks against the fixtures.
import { expect, test, type Locator, type Page } from "@playwright/test";
import { coverageBars, failuresByLevel, failuresByPrinciple, measuredBars, topFixes, type Bar } from "../../src/lib/charts";
import { countsFor } from "../../src/lib/derive";
import { fixtureJson } from "../fixtures";

const CHARTS = [
  "What was measured",
  "Failures by WCAG level",
  "Failures by WCAG principle",
  "Fixes that clear the most failures",
  "Coverage of WCAG 2.2 criteria",
];

function chart(page: Page, id: string): Locator {
  return page.getByTestId(id);
}

/** The label and number of each row or key entry, as shown. */
async function shown(chartLocator: Locator, selector: string): Promise<[string, string][]> {
  return chartLocator.locator(selector).evaluateAll((items) =>
    items.map((item) => [
      item.querySelector(".bar-label, .key-label")?.textContent?.trim() ?? "",
      item.querySelector(".bar-value")?.textContent?.trim() ?? "",
    ]),
  );
}

const expected = (bars: Bar[]) => bars.map((b): [string, string] => [b.label, String(b.value)]);

/** The relative luminance of a computed CSS colour, "rgb(r, g, b)". */
function luminance(css: string): number {
  const parts = css.match(/\d+(\.\d+)?/g);
  expect(parts, `a colour in ${css}`).not.toBeNull();
  const [r, g, b] = parts!.slice(0, 3).map((v) => {
    const c = Number(v) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi! + 0.05) / (lo! + 0.05);
}

test.describe("overview charts", () => {
  test("lead the overview, five of them, each with a heading", async ({ page }) => {
    await page.goto("/example/");
    const headings = page.locator("#at-a-glance h4");
    await expect(headings).toHaveText(CHARTS);
    // Before everything else in the overview.
    const order = await page.locator(".report h3").allTextContents();
    expect(order.slice(0, 2)).toEqual(["At a glance", "How the page was scanned"]);
  });

  test("print the report's numbers beside the bars", async ({ page }) => {
    for (const [path, name] of [
      ["/example/fix-groups/", "fix-groups"],
      ["/example/audit/", "audit"],
      ["/example/axe/", "axe"],
    ] as const) {
      const report = fixtureJson(name);
      await page.goto(path);
      expect(await shown(chart(page, "chart-measured"), ".chart-key li"), name).toEqual(expected(measuredBars(report)));
      expect(await shown(chart(page, "chart-levels"), ".bar-row"), name).toEqual(expected(failuresByLevel(report)));
      expect(await shown(chart(page, "chart-principles"), ".bar-row"), name).toEqual(expected(failuresByPrinciple(report)));
      expect(await shown(chart(page, "chart-fixes"), ".bar-row"), name).toEqual(expected(topFixes(report).bars));
      expect(await shown(chart(page, "chart-coverage"), ".chart-key li"), name).toEqual(
        expected(coverageBars(report.coverage).bars),
      );
    }
  });

  test("say what each result is made of, text and elements", async ({ page }) => {
    for (const name of ["fix-groups", "audit", "axe"] as const) {
      const counts = countsFor(fixtureJson(name));
      await page.goto(`/example/${name}/`);
      const items = chart(page, "chart-measured").locator(".measured-detail li");
      await expect(items, name).toHaveCount(3);
      await expect(items.nth(0), name).toContainText(`${counts.failed.axe} element`);
      await expect(items.nth(1), name).toContainText(`${counts.needsHuman.axe} element`);
      await expect(items.nth(2), name).toContainText(`${counts.notTested.contrast} piece`);
    }
  });

  test("draws each bar as long as its number, against the largest", async ({ page }) => {
    await page.goto("/example/fix-groups/");
    // 8, 3: the fixes that clear the most failures.
    const rows = chart(page, "chart-fixes").locator(".bar-row");
    const track = await rows.nth(0).locator(".bar-track").boundingBox();
    const first = await rows.nth(0).locator(".bar-fill").boundingBox();
    const second = await rows.nth(1).locator(".bar-fill").boundingBox();
    expect(track).not.toBeNull();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    // The track has a 1px border; the longest bar fills the inside of it.
    expect(first!.width).toBeCloseTo(track!.width - 2, 0);
    expect(second!.width / first!.width).toBeCloseTo(3 / 8, 1);
    // A level with no failures draws no bar at all.
    await expect(chart(page, "chart-levels").locator('.bar-row[data-key="A"] .bar-fill')).toHaveCount(0);
  });

  test("say how failures with several criteria are counted, under the chart", async ({ page }) => {
    await page.goto("/example/axe/");
    await expect(chart(page, "chart-principles").locator(".chart-note")).toContainText(
      "A failure listed against more than one criterion counts once, under its first",
    );
  });

  test("have a table of the same numbers that opens", async ({ page }) => {
    const report = fixtureJson("axe");
    await page.goto("/example/axe/");
    const levels = chart(page, "chart-levels");
    const table = levels.getByRole("table", { name: "Failures by WCAG level" });
    await expect(table).toBeHidden();
    await levels.getByText("Table: Failures by WCAG level").click();
    await expect(table).toBeVisible();
    await expect(table.getByRole("columnheader")).toHaveText(["Level", "Failures"]);
    const rows = await table.locator("tbody tr").evaluateAll((trs) =>
      trs.map((tr) => Array.from(tr.children).map((cell) => cell.textContent?.trim() ?? "")),
    );
    expect(rows).toEqual(expected(failuresByLevel(report)));
    // Each row is headed by its label, for screen readers.
    await expect(table.getByRole("rowheader")).toHaveText(failuresByLevel(report).map((b) => b.label));

    const fixes = chart(page, "chart-fixes");
    await fixes.getByText("Table: Fixes that clear the most failures").click();
    await expect(fixes.getByRole("table").getByRole("columnheader")).toHaveText(["Fix", "Level", "Failures it clears"]);
    await expect(fixes.getByRole("table").locator("tbody tr")).toHaveCount(topFixes(report).bars.length);
  });

  test("keep text at 7:1 and bars at 3:1 against what is behind them", async ({ page }) => {
    await page.goto("/example/fix-groups/");
    const dashboard = page.locator("#at-a-glance");
    const pageBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const white = pageBackground === "rgba(0, 0, 0, 0)" ? "rgb(255, 255, 255)" : pageBackground;

    for (const text of await dashboard.locator(".bar-label, .bar-value, .key-label, .chart-note, h4").all()) {
      const colour = await text.evaluate((el) => getComputedStyle(el).color);
      expect(contrast(colour, white), await text.innerText()).toBeGreaterThanOrEqual(7);
    }

    const track = await dashboard.locator(".bar-track").first().evaluate((el) => getComputedStyle(el).backgroundColor);
    for (const fill of await dashboard.locator(".bar-fill").all()) {
      const colour = await fill.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(contrast(colour, track), "bar on its track").toBeGreaterThanOrEqual(3);
      expect(contrast(colour, white), "bar on the page").toBeGreaterThanOrEqual(3);
    }
    // Each part of a stacked bar is edged in its own colour, and has its own pattern.
    const parts = dashboard.locator(".stacked-part");
    expect(await parts.count()).toBeGreaterThan(0);
    const patterns = new Set<string>();
    for (const part of await parts.all()) {
      const style = await part.evaluate((el) => {
        const s = getComputedStyle(el);
        return { border: s.borderTopColor, image: s.backgroundImage, className: el.className };
      });
      expect(contrast(style.border, white), style.className).toBeGreaterThanOrEqual(3);
      patterns.add(`${style.className}|${style.image}`);
    }
    // Different parts never share a pattern.
    expect(new Set([...patterns].map((p) => p.split("|")[1])).size).toBe(patterns.size);
  });

  test("print with their tables open", async ({ page }) => {
    await page.goto("/example/audit/");
    await page.emulateMedia({ media: "print" });
    for (const title of CHARTS) {
      await expect(page.getByRole("table", { name: title })).toBeVisible();
    }
    await expect(page.locator("#at-a-glance .bar-fill").first()).toBeVisible();
  });
});
