// The report's overview (components/Overview.tsx), on the built site with the engine's real
// reports. The numbers are checked against lib/charts.ts, which tests/unit/charts.test.ts checks
// against the fixtures.
import { expect, test } from "@playwright/test";
import { measuredBars, problemGrid, topFixes } from "../../src/lib/charts";
import { countsFor } from "../../src/lib/derive";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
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
    // A picture of the number, so hidden from assistive technology; a bar when there are too many.
    if (Math.max(...bars.map((bar) => bar.value)) <= 20) {
      const squares = await rows.locator(".count-squares").evaluateAll((all) => all.map((el) => el.childElementCount));
      expect(squares, name).toEqual(bars.map((bar) => bar.value));
    }
    await expect(rows.locator("[aria-hidden='true']"), name).toHaveCount(3);
  }
});

test("says what each result is made of, text and elements", async ({ page }) => {
  for (const name of REPORTS) {
    const counts = countsFor(fixtureJson(name));
    await page.goto(`/example/${name}/`);
    const items = page.locator(".measured-detail li");
    await expect(items, name).toHaveCount(3);
    await expect(items.nth(0), name).toContainText(`${counts.failed.axe} element`);
    await expect(items.nth(1), name).toContainText(`${counts.needsHuman.axe} element`);
    await expect(items.nth(2), name).toContainText(`${counts.notTested.contrast} piece`);
  }
});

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
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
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
  const texts = await page.evaluate(() => {
    const behind = (el: Element | null): string => {
      for (let node = el; node !== null; node = node.parentElement) {
        const bg = getComputedStyle(node).backgroundColor;
        if (bg !== "rgba(0, 0, 0, 0)") return bg;
      }
      return "rgb(255, 255, 255)";
    };
    return [...document.querySelectorAll("#overview :is(p, dt, dd, th, h2, h3, h4, li, caption), .problem-part")]
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => ({
        text: el.textContent.trim().slice(0, 30),
        colour: getComputedStyle(el).color,
        ground: behind(el),
        large: parseFloat(getComputedStyle(el).fontSize) >= 24,
        cell: el.classList.contains("problem-part"),
      }));
  });
  expect(texts.filter(({ cell }) => cell).length).toBeGreaterThan(0);
  expect(texts.length).toBeGreaterThan(30);
  for (const { text, colour, ground, large, cell } of texts) {
    if (cell) expect(large, text).toBe(true);
    expect(contrast(colour, ground), `${text}: ${colour} on ${ground}`).toBeGreaterThanOrEqual(large ? 4.5 : 7);
  }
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
});
