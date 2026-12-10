// No layout shift (CLS 0) on the built site's pages, on a desktop, a tablet and a phone, at full
// speed and on slow 4G with a slowed processor (tests/layout-shift.ts). The hosted scan's pages
// are in layout-shift-scan.spec.ts, on the build with the scanner switched on.
import { expect, test } from "@playwright/test";
import { findingAnchor } from "../../src/lib/finding-key";
import { fixtureJson } from "../fixtures";
import { DEVICES, runs, shiftsOn } from "../layout-shift";

const audit = fixtureJson("audit");

const PAGES = [
  "/",
  "/example/",
  "/example/audit/",
  "/example/fix-groups/?tab=fix-first",
  "/example/audit/?tab=failed",
  `/example/audit/#${findingAnchor(audit.failed[0]!)}`,
  "/example/keyboard/?tab=keyboard",
  "/example/reflow/?tab=reflow",
  "/example/audit/?tab=coverage",
  "/accessibility-overlays/",
  "/privacy/",
  "/no-such-page/",
];

test.describe("what keeps it at 0 never hides a page for good", () => {
  test("a link to a report's tab shows the report even when the page's scripts never load", async ({ page }) => {
    // The report waits, invisible, for React to draw the tab asked for (app/layout.tsx): without
    // React, it shows anyway, as the built page has it, after the head script's 8 seconds.
    // The scripts only: the stylesheet sits beside them, and the page needs it.
    await page.route("**/_next/static/chunks/*.js", (route) => route.abort());
    await page.goto("/example/audit/?tab=failed");
    await expect(page.locator("html")).toHaveAttribute("data-view-pending", "");
    await expect(page.locator("main")).toBeHidden();
    await expect(page.locator("main")).toBeVisible({ timeout: 12_000 });
    await expect(page.locator(".site-footer")).toBeVisible();
  });

  test("without JavaScript, nothing is marked: every link and answer shows", async ({ browser, baseURL }) => {
    const context = await browser.newContext({ javaScriptEnabled: false, baseURL, ...DEVICES.mobile });
    const page = await context.newPage();
    await page.goto("/example/audit/?tab=failed");
    await expect(page.locator("html")).not.toHaveAttribute("data-js", "");
    await expect(page.locator("main")).toBeVisible();
    await page.goto("/");
    await expect(
      page.getByRole("navigation", { name: "Site" }).getByRole("link", { name: "Example report" }),
    ).toBeVisible();
    for (const answer of await page.locator(".accordion-panel").all()) await expect(answer).toBeVisible();
    await context.close();
  });

  // What the built page draws before React starts must be what React draws first, or React
  // throws it away and draws again (hydration error #418): the marks above must not change it.
  test("React takes over each page with no error", async ({ page }) => {
    const problems: string[] = [];
    page.on("console", (message) => {
      // Not a file the test server can't find: Next.js prefetches __next.<page>.__PAGE__.txt,
      // which the static export writes as __next.<page>/__PAGE__.txt.
      if (message.text().startsWith("Failed to load resource")) return;
      if (message.type() === "error" || message.type() === "warning") problems.push(message.text());
    });
    page.on("pageerror", (error) => problems.push(error.message));
    for (const path of ["/", "/example/audit/?tab=failed", "/privacy/"]) {
      await page.goto(path);
      await page.waitForLoadState("networkidle");
    }
    expect(problems).toEqual([]);
  });
});

// Slow on the tablet and desktop too: the landing page (the header and the questions) and a link
// to a report's tab (the report waiting for its view).
const SLOW_EVERYWHERE = ["/", "/example/audit/?tab=failed"];

for (const { path, device, slow } of runs(PAGES, SLOW_EVERYWHERE)) {
  test(`${path} on a ${device}${slow ? ", slow 4G" : ""}: nothing shifts`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000);
    const shifts = await shiftsOn(browser, baseURL!, path, DEVICES[device]!, slow);
    expect(shifts).toEqual([]);
  });
}
