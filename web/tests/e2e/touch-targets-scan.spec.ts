// Target sizes (tests/targets.ts) on the hosted scan's pages, on the build with the scanner
// switched on against the mock API (playwright.config.ts, project scan-flow): the scan box, a
// scan in progress, a report from its permalink, a failed scan and an unknown one.
import { readFileSync } from "node:fs";
import { expect, test } from "@playwright/test";
import { SIZES, expectControlsAtLeast } from "../targets";

const presets = JSON.parse(readFileSync(new URL("../../scripts/mock-api-presets.json", import.meta.url), "utf-8")) as {
  done: Record<"axe", string>;
  running: string;
  failed: Record<"load-failed", string>;
  missing: string;
};

/** Each page and its heading, shown once the page has what it came for (a scan's state comes from the API). */
const PAGES: [string, string][] = [
  ["/", "Check a web page against WCAG 2.2, and see how to fix what fails."],
  [`/scan/?id=${presets.running}`, "Scanning a page"],
  [`/r/?id=${presets.done.axe}`, "axe fixture"],
  [`/r/?id=${presets.done.axe}&tab=failed`, "axe fixture"],
  [`/r/?id=${presets.failed["load-failed"]}`, "The scan didn’t finish"],
  [`/r/?id=${presets.missing}`, "No scan with this id"],
];

for (const { device, viewport, hasTouch, min } of SIZES) {
  test.describe(`on a ${device}`, () => {
    test.use({ viewport, hasTouch });

    for (const [path, heading] of PAGES) {
      test(`every control on ${path} is at least ${min}px each way`, async ({ page }) => {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toHaveText(heading);
        await expect(page.locator("html")).not.toHaveAttribute("data-view-pending");
        await expectControlsAtLeast(page, min);
      });
    }
  });
}
