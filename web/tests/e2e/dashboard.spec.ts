// The overview's five charts (components/Dashboard.tsx), on the built site with the engine's
// real reports. The numbers are checked against lib/charts.ts, which tests/unit/charts.test.ts
// checks against the fixtures.
import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  coverageBars,
  failuresByLevel,
  failuresByPrinciple,
  measuredBars,
  topFixes,
  type Bar,
} from "../../src/lib/charts";
import { countsFor } from "../../src/lib/derive";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

// In the order of the design's cards: the three small ones, then the fixes (wide) and principles.
const CHARTS = [
  "What was measured",
  "Failures by WCAG level",
  "Coverage of WCAG 2.2 criteria",
  "Fixes that clear the most failures",
  "Failures by WCAG principle",
];

function chart(page: Page, id: string): Locator {
  return page.getByTestId(id);
}

/** The label and number of each row or key entry, as shown. */
async function shown(chartLocator: Locator, selector: string): Promise<[string, string][]> {
  return chartLocator
    .locator(selector)
    .evaluateAll((items) =>
      items.map((item) => [
        item.querySelector(".bar-label, .key-label")?.textContent?.trim() ?? "",
        item.querySelector(".bar-value")?.textContent?.trim() ?? "",
      ]),
    );
}

const expected = (bars: Bar[]) => bars.map((b): [string, string] => [b.label, String(b.value)]);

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
      expect(await shown(chart(page, "chart-principles"), ".bar-row"), name).toEqual(
        expected(failuresByPrinciple(report)),
      );
      // The fix cards are rows too: the change is the label, the failures it clears the value.
      expect(await shown(chart(page, "chart-fixes"), ".bar-row"), name).toEqual(expected(topFixes(report).bars));
      expect(await shown(chart(page, "chart-coverage"), ".bar-row"), name).toEqual(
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
    // 8, 3: the fixes that clear the most failures, each card with a bar along its foot.
    const rows = chart(page, "chart-fixes").locator(".fix-card");
    const track = await rows.nth(0).locator(".fix-card-bar").boundingBox();
    const first = await rows.nth(0).locator(".bar-fill").boundingBox();
    const second = await rows.nth(1).locator(".bar-fill").boundingBox();
    expect(track).not.toBeNull();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    // The longest bar fills its track.
    expect(first!.width).toBeCloseTo(track!.width, 0);
    expect(second!.width / first!.width).toBeCloseTo(3 / 8, 1);
    // The same in the coverage chart's bars (2, 32, 52), which have a 1px-bordered track.
    const coverage = chart(page, "chart-coverage").locator(".bar-row");
    const coverageTrack = await coverage.nth(2).locator(".bar-track").boundingBox();
    const most = await coverage.nth(2).locator(".bar-fill").boundingBox();
    const partly = await coverage.nth(1).locator(".bar-fill").boundingBox();
    expect(most!.width).toBeCloseTo(coverageTrack!.width - 2, 0);
    expect(partly!.width / most!.width).toBeCloseTo(32 / 52, 1);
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
    const rows = await table
      .locator("tbody tr")
      .evaluateAll((trs) => trs.map((tr) => Array.from(tr.children).map((cell) => cell.textContent?.trim() ?? "")));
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
    // The charts are white cards on the page's pale ground: check against both.
    const card = await dashboard
      .locator(".chart")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const ground = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    expect(card).toBe("rgb(255, 255, 255)");

    const texts = await dashboard
      .locator(".bar-label, .bar-value, .key-label, .chart-note, h4, .fix-card-why, .fix-card-unit")
      .all();
    expect(texts.length).toBeGreaterThan(20);
    for (const text of texts) {
      const colour = await text.evaluate((el) => getComputedStyle(el).color);
      expect(contrast(colour, card), await text.innerText()).toBeGreaterThanOrEqual(7);
    }
    const lead = await dashboard.locator(".section-lead").evaluate((el) => getComputedStyle(el).color);
    expect(contrast(lead, ground), "the lead on the page's ground").toBeGreaterThanOrEqual(7);

    const track = await dashboard
      .locator(".bar-track")
      .first()
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const fills = await dashboard.locator(".bar-fill").all();
    expect(fills.length).toBeGreaterThan(0);
    for (const fill of fills) {
      const colour = await fill.evaluate((el) => getComputedStyle(el).backgroundColor);
      expect(contrast(colour, track), "bar on its track").toBeGreaterThanOrEqual(3);
      expect(contrast(colour, card), "bar on the card").toBeGreaterThanOrEqual(3);
    }

    // The donut: each part a solid status colour (failed red, needs a human orange, not tested
    // grey: neither good nor bad), at least 3:1 on the card and on the ring behind it. The key
    // beside it names each part with its count, so the colours are never the only telling.
    const solid = ["rgb(185, 28, 28)", "rgb(163, 84, 10)", "rgb(75, 85, 99)"];
    const donut = chart(page, "chart-measured").getByTestId("donut");
    const ring = await donut.locator(".donut-track").evaluate((el) => getComputedStyle(el).stroke);
    // Only parts above 0 are drawn: each in its own result's colour (donut-arc-1 is Failed).
    const arcs = await donut.locator(".donut-arc").evaluateAll((all) =>
      all.map((el) => ({
        part: Number(/donut-arc-(\d)/.exec(el.getAttribute("class") ?? "")?.[1]),
        stroke: getComputedStyle(el).stroke,
      })),
    );
    expect(arcs.length).toBeGreaterThan(0);
    for (const { part, stroke } of arcs) {
      expect(stroke, `part ${part}`).toBe(solid[part - 1]);
    }
    await expect(donut.locator("pattern")).toHaveCount(0);
    for (const ink of solid) {
      expect(contrast(ink, card), `donut part ${ink} on the card`).toBeGreaterThanOrEqual(3);
      expect(contrast(ink, ring), `donut part ${ink} on its ring`).toBeGreaterThanOrEqual(3);
    }
    // The key repeats each part's colour beside its name and count, solid too.
    const samples = await chart(page, "chart-measured")
      .locator(".key-sample")
      .evaluateAll((all) =>
        all.map((el) => ({
          colour: getComputedStyle(el).backgroundColor,
          image: getComputedStyle(el).backgroundImage,
        })),
      );
    expect(samples).toEqual(solid.map((colour) => ({ colour, image: "none" })));
  });

  test("the donut shows counts and their total, never a share or percentage", async ({ page }) => {
    for (const name of ["fix-groups", "audit", "axe"] as const) {
      const bars = measuredBars(fixtureJson(name));
      const total = bars.reduce((sum, b) => sum + b.value, 0);
      await page.goto(`/example/${name}/`);
      const measured = chart(page, "chart-measured");
      const donut = measured.getByTestId("donut");
      // The total in the middle, as a number of findings.
      await expect(donut.locator(".donut-total"), name).toHaveText(String(total));
      await expect(donut.locator(".donut-unit"), name).toHaveText(total === 1 ? "finding" : "findings");
      // One arc per result with any findings.
      await expect(donut.locator(".donut-arc"), name).toHaveCount(bars.filter((b) => b.value > 0).length);
      // Nothing in the card, drawn or written, labels or hidden text, is a percentage or a grade.
      const everything = await measured.evaluate((el) =>
        [
          el.textContent ?? "",
          ...Array.from(el.querySelectorAll("*")).flatMap((child) =>
            ["aria-label", "title", "aria-description"].map((a) => child.getAttribute(a) ?? ""),
          ),
        ].join("\n"),
      );
      expect(everything, name).not.toMatch(/%|percent/i);
      expect(bannedWordsIn(everything, true), name).toEqual([]);
      await expect(measured.locator(".chart-note").first()).toHaveText(/^Counts, not a grade\./);
    }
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
