// No layout shift (CLS 0) on the hosted scan's pages, on the build with the scanner switched on
// against the mock API (playwright.config.ts, project scan-flow): the landing page with the scan
// box and Cloudflare's bot check, a scan in progress, a scan that finishes into its report, a
// permalink, a failed scan, and a check of several pages running and finished. On a desktop, a tablet and a phone, at full speed and on slow 4G.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { DEVICES, runs, shiftsOn } from "../layout-shift";

const presets = JSON.parse(readFileSync(new URL("../../scripts/mock-api-presets.json", import.meta.url), "utf-8")) as {
  done: Record<"fix-groups" | "audit", string>;
  running: string;
  failed: Record<"load-failed", string>;
  checks: Record<"done" | "running", { id: string }>;
};

/** Waits for a check's overview: it is drawn once every page's report has come from the API. */
const checkOverview = async (page: Page) => {
  await expect(page.locator("#check-heading")).toBeVisible({ timeout: 60_000 });
};

/** Waits for the report's heading: a scan's report comes from the API after the page loads. */
const report = async (page: Page) => {
  await expect(page.locator("#report-heading")).toBeVisible({ timeout: 60_000 });
};

// Every poll moves a mock audit on a step: this one goes through each stage, then shows its report.
const SCAN_TO_REPORT = `/scan/?id=${presets.done["fix-groups"]}`;

/** Each page, and what to wait for before measuring (a report comes from the API after the page loads). */
const PAGES = new Map<string, ((page: Page) => Promise<void>) | undefined>([
  ["/", undefined],
  [`/scan/?id=${presets.running}`, undefined],
  [SCAN_TO_REPORT, report],
  [`/r/?id=${presets.done.audit}`, report],
  [`/r/?id=${presets.done.audit}&tab=failed`, report],
  [`/r/?id=${presets.failed["load-failed"]}`, undefined],
  [`/check/?id=${presets.checks.running.id}`, undefined],
  [`/check/?id=${presets.checks.done.id}`, checkOverview],
]);

// Slow on the tablet and desktop too: a scan going from progress to its report.
for (const { path, device, slow } of runs([...PAGES.keys()], [SCAN_TO_REPORT])) {
  test(`${path} on a ${device}${slow ? ", slow 4G" : ""}: nothing shifts`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const shifts = await shiftsOn(browser, baseURL!, path, DEVICES[device]!, slow, PAGES.get(path));
    expect(shifts).toEqual([]);
  });
}
