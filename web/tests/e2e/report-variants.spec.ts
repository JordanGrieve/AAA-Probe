// Reports changed by hand (no screenshot, a long address, nothing failed, an old format), shown
// the only way a report other than the examples reaches the site: as a hosted scan's permalink,
// /r/?id=<id>. The page asks the mock API for the audit, and the test answers with the changed
// report instead. Runs in the scan-flow project (playwright.config.ts), on out-scan/.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Report } from "../../src/lib/report";
import { fixtureBytes, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

const API = "http://127.0.0.1:3199";
const presets = JSON.parse(readFileSync(new URL("../../scripts/mock-api-presets.json", import.meta.url), "utf-8")) as {
  done: Record<"audit", string>;
};

const audit = fixtureJson("audit");
const nav = (page: Page) => page.getByRole("navigation", { name: "In this report" });
const band = (page: Page) => page.getByTestId("report-band");

let nextId = 900;

/**
 * Shows `report` at a permalink of its own: a finished audit as the mock API sends one (its
 * headers and fields, from a preset), with this report in it, and the audit fixture's
 * screenshots or none.
 */
async function showReport(page: Page, report: unknown, withScreenshot: boolean) {
  const id = `00000000-0000-4000-8000-${String(nextId++).padStart(12, "0")}`;
  await page.route(`${API}/v1/audits/${id}`, async (route) => {
    const real = await route.fetch({ url: `${API}/v1/audits/${presets.done.audit}` });
    const body = (await real.json()) as Record<string, unknown>;
    await route.fulfill({
      response: real,
      json: {
        ...body,
        id,
        report,
        screenshot: withScreenshot ? `/v1/audits/${id}/screenshot` : null,
        reflowScreenshot: withScreenshot ? `/v1/audits/${id}/screenshot-320` : null,
      },
    });
  });
  for (const [path, file] of [
    ["screenshot", "audit.jpg"],
    ["screenshot-320", "audit-320.jpg"],
  ]) {
    await page.route(`${API}/v1/audits/${id}/${path}`, (route) =>
      route.fulfill({ body: Buffer.from(fixtureBytes(file!)), contentType: "image/jpeg" }),
    );
  }
  await page.goto(`/r/?id=${id}`);
  await expect(page.locator("#report-heading")).toBeVisible();
}

test("with nothing failed and nothing for a person to look at, where the problems are says so and no more", async ({
  page,
}) => {
  const none = <T extends { failed: unknown[]; needsHuman: unknown[] } | null>(part: T) =>
    part === null ? part : { ...part, failed: [], needsHuman: [] };
  const clean = {
    ...audit,
    failed: [],
    needsHuman: [],
    fixGroups: [],
    axe: none(audit.axe),
    interaction: none(audit.interaction),
    reflow: none(audit.reflow),
    structure: audit.structure === null ? null : { ...audit.structure, needsHuman: [] },
    images: audit.images === null ? null : { ...audit.images, needsHuman: [] },
  };
  await showReport(page, clean, false);
  const problems = page.getByTestId("problems");
  await expect(problems).toHaveText("Where the problems areNo problems found in what was measured.");
  expect(bannedWordsIn(await problems.innerText(), true)).toEqual([]);

  // An empty list has nothing to filter. The failed tab's exempt text, if any, still has.
  const filters = page.getByRole("group", { name: "Filter the findings" });
  await nav(page).getByRole("link", { name: "Needs a human" }).click();
  await expect(page.getByText("Nothing on this page needs a human decision.")).toBeVisible();
  await expect(filters).toHaveCount(0);
  // (The report's live region, outside the list, still says it to a screen reader.)
  await expect(page.locator("#findings").getByText("Needs a human: showing all 0.", { exact: true })).toHaveCount(0);
  await expect(page.getByText(/The scan found these/)).toHaveCount(0);
  await nav(page).getByRole("link", { name: "Failed" }).click();
  await expect(page.getByText("Nothing on this page is in the failed list.")).toBeVisible();
  await expect(filters).toHaveCount(audit.exempt.length > 0 ? 1 : 0);
});

test.describe("header band", () => {
  test("leaves the screenshot's frame out when there is no screenshot, and the text takes the width", async ({
    page,
  }) => {
    await showReport(page, audit, false);
    await expect(page.locator("#report-heading")).toHaveText(audit.target.title);
    await expect(band(page).locator(".band-shot")).toHaveCount(0);
    await expect(band(page)).toHaveClass(/no-shot/);
    await expect(band(page).locator(".band-source")).toHaveText("Report · scanned by WCAG Checker's hosted scanner");
    const notice = await band(page).locator(".report-notice").boundingBox();
    expect(notice!.width).toBeGreaterThan(1000);
  });

  test("offers to open the address only when it is a web address, and wraps a long one so all of it shows", async ({
    page,
  }) => {
    const long = `https://shop.example.com/collections/${"silk-sleepwear-".repeat(12)}?page=2`;
    await showReport(page, { ...audit, target: { ...audit.target, finalUrl: long, requestedUrl: long } }, true);
    const open = band(page).getByRole("link", { name: "Open the scanned page" });
    await expect(open).toHaveAttribute("href", long);
    const box = await open.boundingBox();
    expect(box!.height).toBeGreaterThanOrEqual(44);
    expect(box!.width).toBeGreaterThanOrEqual(44);
    const address = band(page).locator(".address-text");
    await expect(address).toHaveText(long);
    // Wrapped, never cut: a tooltip (title) can't be opened from a keyboard or a touch screen, so
    // cut text would be lost at 400% zoom (1.4.10) and with more text spacing (1.4.12).
    for (const width of [1280, 320]) {
      await page.setViewportSize({ width, height: 800 });
      expect(
        await address.evaluate((el) => [
          getComputedStyle(el).textOverflow,
          el.scrollWidth > el.clientWidth,
          document.documentElement.scrollWidth > document.documentElement.clientWidth,
        ]),
      ).toEqual(["clip", false, false]);
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    // Written out whole in "How the page was scanned".
    await expect(page.locator(".conditions")).toContainText(long);

    // Never for an address that isn't http or https.
    const script = "javascript:alert(1)";
    await showReport(page, { ...audit, target: { ...audit.target, finalUrl: script, requestedUrl: script } }, true);
    await expect(band(page).locator(".address-text")).toHaveText(script);
    await expect(band(page).getByRole("link", { name: /^Open/ })).toHaveCount(0);
  });
});

test("with nothing failed, says so plainly and draws no result: a 0, no tick", async ({ page }) => {
  const zeroFailures: Report = {
    ...audit,
    target: { ...audit.target, title: "Nothing failed" },
    failed: [],
    fixGroups: [],
  };
  await showReport(page, zeroFailures, true);
  await expect(page.locator("#report-heading")).toHaveText("Nothing failed");
  await expect(page.locator("#overview-heading")).toHaveText(/^Nothing that was measured failed/);
  // A plain 0, with no square for it, and no fixes: nothing drawn that reads as a pass.
  const failed = page.getByRole("list", { name: "Counts" }).getByRole("listitem").first();
  await expect(failed.locator(".count-value")).toHaveText("0");
  await expect(failed.locator(".count-square")).toHaveCount(0);
  await expect(page.getByTestId("top-fixes")).toContainText("Nothing failed, so there are no fixes.");
  await expect(page.getByTestId("top-fixes").getByRole("listitem")).toHaveCount(0);
  expect(bannedWordsIn(await page.locator(".report").innerText(), true)).toEqual([]);
  await nav(page)
    .getByRole("link", { name: /^What to fix first/ })
    .click();
  await expect(page.locator("#fix-first")).toContainText("Nothing failed, so there is nothing to fix first.");
});

test("with more findings than squares can show, draws bars against the largest count", async ({ page }) => {
  const one = audit.failed[0]!;
  const many: Report = {
    ...audit,
    failed: Array.from({ length: 40 }, (_, i) => ({ ...one, selector: `${one.selector}:nth-child(${i + 1})` })),
    fixGroups: [],
  };
  await showReport(page, many, true);
  const rows = page.getByRole("list", { name: "Counts" }).getByRole("listitem");
  await expect(rows.first().locator(".count-value")).toHaveText("40");
  await expect(page.locator(".count-square")).toHaveCount(0);
  const widths = await rows
    .locator(".bar-fill")
    .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().width / el.parentElement!.clientWidth));
  // 40 failed fill the bar; the 4 for a person are a tenth of it.
  expect(widths[0]).toBeCloseTo(1, 1);
  expect(widths[1]).toBeCloseTo(0.1, 1);
});

test("says so when a report is from before the keyboard walk", async ({ page }) => {
  const report = fixtureJson("interaction");
  const { interaction, ...rest } = report;
  expect(interaction).not.toBeNull();
  const old = {
    ...rest,
    schemaVersion: 1,
    fixGroups: report.fixGroups
      .filter((g) => g.kind !== "interaction-rule")
      .map(({ rule, ...g }) => ({ ...g, axeRule: rule })),
  };
  await showReport(page, old, true);
  await expect(page.locator("#report-heading")).toHaveText(report.target.title);
  await nav(page).getByRole("link", { name: "Keyboard" }).click();
  await expect(page.getByTestId("keyboard-walk")).toContainText(
    "from before WCAG Checker walked pages with the keyboard",
  );
  await expect(page.getByRole("list", { name: "Tab order" })).toHaveCount(0);
});
