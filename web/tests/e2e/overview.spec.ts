// The report's overview (components/Overview.tsx), on the built site with the engine's real
// reports. The numbers are checked against lib/charts.ts, which tests/unit/charts.test.ts checks
// against the fixtures.
import { expect, test } from "@playwright/test";
import { measuredBars, problemGrid, topFixes } from "../../src/lib/charts";
import { countsFor } from "../../src/lib/derive";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
import { textColours } from "../ground";
import { bannedWordsIn } from "../wording";

const REPORTS = ["fix-groups", "audit", "axe"] as const;

test("leads with what was found, then its parts, each under a heading", async ({ page }) => {
  await page.goto("/example/audit/");
  await expect(page.locator("#overview-heading")).toHaveText(
    "This page has 7 failures, and 4 things a person should look at",
  );
  await expect(page.locator("#overview h3")).toHaveText([
    "Fixes that clear the most failures",
    "Where the problems are",
    "How the page was scanned",
  ]);
  // The prompt for an agent comes after every view, whichever tab shows.
  await expect(page.getByRole("heading", { level: 2, name: "Give this to your agent" })).toBeVisible();
});

test("gives the three counts, a square for each finding", async ({ page }) => {
  for (const name of REPORTS) {
    const bars = measuredBars(fixtureJson(name));
    await page.goto(`/example/${name}/`);
    const rows = page.getByRole("list", { name: "Counts" }).getByRole("listitem");
    await expect(rows, name).toHaveCount(3);
    for (const [index, bar] of bars.entries()) {
      await expect(rows.nth(index).locator(".count-value"), name).toHaveText(String(bar.value));
      await expect(rows.nth(index), name).toContainText(bar.label);
    }
    // A picture of the number, so hidden from assistive technology.
    const squares = await rows.locator(".count-squares").evaluateAll((all) => all.map((el) => el.childElementCount));
    expect(squares, name).toEqual(bars.map((bar) => bar.value));
    await expect(rows.locator("[aria-hidden='true']"), name).toHaveCount(3);
  }
});

test("says what each result is made of, text and elements", async ({ page }) => {
  // The report with something in every count, so no number can stand in for another.
  const counts = countsFor(fixtureJson("interaction"));
  await page.goto("/example/keyboard/");
  const items = page.locator(".measured-detail li");
  await expect(items).toHaveCount(3);
  await expect(items.nth(0)).toContainText(
    new RegExp(
      `^Failed: ${counts.failed.contrast} pieces? of text .*, ${counts.failed.axe} elements? failing an axe-core rule, ${counts.failed.interaction} elements? failing a keyboard .* and ${counts.failed.reflow} elements? running past`,
    ),
  );
  await expect(items.nth(1)).toContainText(
    new RegExp(`^Needs a human: ${counts.needsHuman.contrast} pieces? of text .*, ${counts.needsHuman.axe} element`),
  );
  await expect(items.nth(2)).toContainText(new RegExp(`^Not tested: ${counts.notTested.contrast} piece`));
});

for (const width of [1280, 390, 320]) {
  test(`at ${width}px what each count is made of opens over the page, moving nothing, and closes`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto("/example/keyboard/");
    const button = page.getByRole("button", { name: "What each count is made of" });
    // The box the button opens, found through the button itself rather than a class.
    const box = page.locator(`[id="${await button.getAttribute("popovertarget")}"]`);
    const after = page.locator("#overview h3").first();
    await expect(box).toBeHidden();
    const below = await after.evaluate((el) => el.getBoundingClientRect().top + window.scrollY);

    await button.click();
    await expect(box).toBeVisible();
    await expect(box.getByRole("listitem")).toHaveCount(3);
    // Over the page, not in it: what comes after stays where it was.
    expect(await after.evaluate((el) => el.getBoundingClientRect().top + window.scrollY)).toBe(below);
    // Inside the window, under its button (or over it, when there is no room below).
    const shown = (await box.boundingBox())!;
    const from = (await button.boundingBox())!;
    expect(shown.x).toBeGreaterThanOrEqual(0);
    expect(shown.x + shown.width).toBeLessThanOrEqual(width);
    expect(shown.y >= from.y + from.height || shown.y + shown.height <= from.y).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    // Escape shuts it and focus is back on its button.
    await box.getByRole("button", { name: "Close" }).focus();
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
    await expect(button).toBeFocused();

    // Its Close button shuts it too. On a laptop or desktop it is wider than its one word:
    // at least 9rem (144px).
    await button.click();
    const close = box.getByRole("button", { name: "Close" });
    if (width >= 1024) expect((await close.boundingBox())!.width).toBeGreaterThanOrEqual(144);
    await close.click();
    await expect(box).toBeHidden();
  });
}

test("lists the fixes that clear the most, most first, with the text before and after", async ({ page }) => {
  for (const name of REPORTS) {
    const top = topFixes(fixtureJson(name)).bars;
    await page.goto(`/example/${name}/`);
    const rows = page.getByTestId("top-fixes").getByRole("listitem");
    await expect(rows, name).toHaveCount(top.length);
    for (const [index, bar] of top.entries()) {
      await expect(rows.nth(index).locator(".count-value"), name).toHaveText(String(bar.value));
      await expect(rows.nth(index).locator("h4"), name).toContainText(bar.label);
      if (bar.group.kind === "contrast") {
        const inks = await rows
          .nth(index)
          .locator("canvas")
          .evaluateAll((all) => all.map((el) => el.getAttribute("data-ink")));
        expect(inks, name).toEqual([bar.group.ink, bar.group.fixes[0]!.colour]);
      }
    }
  }
});

test("shows where the problems are, by principle and level", async ({ page }) => {
  for (const name of REPORTS) {
    const grid = problemGrid(fixtureJson(name));
    await page.goto(`/example/${name}/`);
    const table = page.getByRole("table", { name: /^By WCAG principle and level/ });
    await expect(table.getByRole("columnheader"), name).toHaveText(["A", "AA", "AAA"]);
    for (const row of grid) {
      const cells = table.locator(`tr[data-key="${row.key}"]`).getByRole("cell");
      for (const [index, cell] of row.cells.entries()) {
        const words = [
          cell.failed > 0 ? `${cell.failed} failed` : "",
          cell.toCheck > 0 ? `${cell.toCheck} for a person to check` : "",
        ].filter((part) => part !== "");
        const shown = ((await cells.nth(index).textContent()) ?? "").replace(/\s+/g, " ").trim();
        expect(shown, `${name}, ${row.name}, ${cell.level}`).toBe(words.length === 0 ? "0" : words.join(" "));
      }
    }
  }
});

test("on a phone, gives each principle with a problem its own block, and the rest a line", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/example/audit/");
  await expect(page.getByRole("table", { name: /^By WCAG principle/ })).toBeHidden();
  const narrow = page.getByTestId("problems-narrow");
  await expect(narrow.getByRole("heading", { level: 4 })).toHaveText(["Perceivable"]);
  await expect(narrow.getByRole("listitem")).toHaveText([
    "Operable None found",
    "Understandable None found",
    "Robust None found",
  ]);
  await expect(narrow.getByRole("definition")).toHaveText([
    "2 for a person to check",
    /^6 failed 2 for a person/,
    "1 failed",
  ]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
});

test("on a phone, the report's two buttons share the row, half each", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  // The example's one-line header, and the full one.
  for (const path of ["/example/", "/example/audit/"]) {
    await page.goto(path);
    const copy = (await page.getByRole("button", { name: "Copy link" }).boundingBox())!;
    const save = (await page.getByRole("button", { name: "Save as PDF" }).boundingBox())!;
    expect(copy.y, path).toBe(save.y);
    expect(Math.abs(copy.width - save.width), path).toBeLessThanOrEqual(1);
    const around = (await page.locator(".band-actions").boundingBox())!;
    expect(save.x + save.width, path).toBeCloseTo(around.x + around.width, 0);
    expect(around.width, path).toBeGreaterThan(340);
  }
});

test("says one thing not looked inside as a sentence, not a list", async ({ page }) => {
  expect(fixtureJson("axe").limitations).toHaveLength(1);
  await page.goto("/example/axe/");
  const value = page.locator("dt", { hasText: "Not looked inside" }).locator("xpath=following-sibling::dd");
  await expect(value).toContainText("the text inside wasn't measured");
  await expect(value.getByRole("listitem")).toHaveCount(0);
});

test("shows the grid or the blocks, never both, either side of 48rem", async ({ page }) => {
  await page.goto("/example/audit/");
  const table = page.getByRole("table", { name: /^By WCAG principle/ });
  for (const [width, wide] of [
    [767, false],
    [768, true],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await expect(table).toBeVisible({ visible: wide });
    await expect(page.getByTestId("problems-narrow")).toBeVisible({ visible: !wide });
  }
});

test("a report with nothing failed says so plainly, with no verdict", async ({ page }) => {
  await page.goto("/example/structure/");
  await expect(page.locator("#overview-heading")).toHaveText(/^Nothing that was measured failed/);
  await expect(page.getByTestId("top-fixes")).toContainText("Nothing failed, so there are no fixes.");
  await expect(page.getByTestId("problems-lead")).toHaveText(
    "Nothing that was measured failed. What is left is for a person to check.",
  );
  expect(bannedWordsIn(await page.locator("#overview").innerText(), true)).toEqual([]);
});

test("keeps its text at 7:1, and the grid's numbers large enough to read on their colours", async ({ page }) => {
  await page.goto("/example/audit/");
  const cells = await textColours(page, ".problem-grid .problem-part");
  expect(cells.length).toBeGreaterThan(0);
  for (const { text, colour, ground, large } of cells) {
    expect(large, text).toBe(true);
    expect(contrast(colour, ground), text).toBeGreaterThanOrEqual(4.5);
  }
  const texts = await textColours(page, "#overview :is(p, dt, dd, th, h2, h3, h4, li, caption)");
  expect(texts.length).toBeGreaterThan(30);
  for (const { text, colour, ground } of texts) expect(contrast(colour, ground), text).toBeGreaterThanOrEqual(7);
});

test("never shows a share, a percentage or a grade", async ({ page }) => {
  for (const name of REPORTS) {
    await page.goto(`/example/${name}/`);
    const everything = (await page.locator("#overview").textContent()) ?? "";
    expect(everything, name).not.toMatch(/%|percent/i);
    expect(bannedWordsIn(everything, true), name).toEqual([]);
  }
});

test("prints every part with its numbers", async ({ page }) => {
  await page.goto("/example/audit/");
  await page.emulateMedia({ media: "print" });
  for (const title of ["Fixes that clear the most failures", "Where the problems are", "How the page was scanned"]) {
    await expect(page.locator("#overview").getByRole("heading", { name: title })).toBeVisible();
  }
  await expect(page.getByRole("table", { name: /^By WCAG principle/ })).toBeVisible();
  await expect(page.getByTestId("problems-narrow")).toBeHidden();
  for (const count of await page.getByRole("list", { name: "Counts" }).locator(".count-value").all()) {
    await expect(count).toBeVisible();
  }
});
