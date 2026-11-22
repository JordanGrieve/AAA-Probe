// The landing page at /, on the built site. The build has no NEXT_PUBLIC_PROBE_API, so the
// scan box says the hosted scan is coming.
import { expect, test } from "@playwright/test";
import { coverageBars } from "../../src/lib/charts";
import { coverageSummary } from "../../src/lib/coverage";
import { GITHUB_ACTION_URL } from "../../src/lib/links";
import { fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

test.describe("landing page", () => {
  test("leads with the scan box, switched off until the hosted scan is live", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Probe");
    const form = page.getByRole("form", { name: "Scan a page" });
    const box = form.getByLabel("Address of the page to scan");
    await expect(box).toBeDisabled();
    await expect(form.getByRole("button", { name: "Scan" })).toBeDisabled();
    // The note is the box's description, so a screen reader hears why it is switched off.
    await expect(box).toHaveAccessibleDescription(/^The hosted scan is coming\./);
    await expect(form.getByRole("link", { name: "see an example report" })).toHaveAttribute("href", "/example/");
    await expect(form.getByRole("link", { name: "the Probe GitHub Action" })).toHaveAttribute("href", GITHUB_ACTION_URL);
  });

  for (const path of ["/scan/?id=00000000-0000-4000-8000-000000000001", "/r/?id=00000000-0000-4000-8000-000000000001"]) {
    test(`says the hosted scan isn't available at ${path.split("?")[0]}, and links to the example`, async ({ page }) => {
      const requests: string[] = [];
      page.on("request", (request) => requests.push(request.url()));
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hosted scan");
      await expect(page.locator(".unavailable")).toContainText("The hosted scan isn’t available on this site yet");
      await expect(page.getByRole("link", { name: "See an example report" })).toHaveAttribute("href", "/example/");
      await expect(page.getByRole("link", { name: "the Probe GitHub Action" })).toHaveAttribute("href", GITHUB_ACTION_URL);
      await expect(page.getByRole("link", { name: "open a report file" })).toHaveAttribute("href", "/view/");
      // Nothing is asked of any scanner.
      expect(requests.filter((url) => url.includes("/v1/audits"))).toEqual([]);
    });
  }

  test("says what Probe measures, what it can't tell you, and the ways to use it", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "What Probe measures",
      "What it can’t tell you",
      "Ways to use it",
    ]);
    const measures = page.getByRole("region", { name: "What Probe measures" });
    await expect(measures.getByRole("heading", { level: 3 })).toContainText([
      "Colours measured from pixels",
      "Every fix verified in the page",
    ]);
    const limits = page.getByRole("region", { name: "What it can’t tell you" });
    await expect(limits.locator(".notice")).toHaveText(
      "An automated scan can't show a page is accessible. It shows what was measured.",
    );
  });

  test("gives the coverage numbers every report carries", async ({ page }) => {
    const coverage = fixtureJson("audit").coverage;
    const summary = coverageSummary(coverage);
    const [checked, partly, notChecked] = coverageBars(coverage).bars.map((b) => b.value);
    await page.goto("/");
    const limits = page.getByRole("region", { name: "What it can’t tell you" });
    await expect(limits).toContainText(
      `WCAG 2.2 has ${summary.total} criteria at levels A, AA and AAA that can still be tested (4.1.1 is obsolete). ` +
        `Automated checks reach ${summary.looked} of them at least in part. The other ${summary.needPerson} need a person.`,
    );
    await expect(limits.locator(".coverage-numbers li")).toHaveText([
      new RegExp(`^${checked} checked`),
      new RegExp(`^${partly} partly checked`),
      new RegExp(`^${notChecked} not checked`),
    ]);
  });

  test("links to each way of using Probe, and they open", async ({ page }) => {
    await page.goto("/");
    const ways = page.getByRole("region", { name: "Ways to use it" });
    await expect(ways.getByRole("link", { name: "How to set up the Probe GitHub Action" })).toHaveAttribute(
      "href",
      GITHUB_ACTION_URL,
    );
    await ways.getByRole("link", { name: "Open a report" }).click();
    await expect(page).toHaveURL(/\/view\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Probe report viewer");
    await expect(page.getByLabel("Choose report files or a .zip")).toBeVisible();

    await page.goto("/");
    await ways.getByRole("link", { name: "the example report" }).click();
    await expect(page).toHaveURL(/\/example\/$/);
    await expect(page.locator("#report-heading")).toHaveText("Report: Fix groups fixture");
  });

  test("can be used from the keyboard, skipping the switched-off box", async ({ page }) => {
    await page.goto("/");
    const reached: string[] = [];
    for (let i = 0; i < 6; i++) {
      await page.keyboard.press("Tab");
      reached.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "nothing"));
    }
    expect(reached).toEqual([
      "Skip to main content",
      "Probe",
      "Open a report",
      "Example report",
      "see an example report",
      "the Probe GitHub Action",
    ]);
  });

  test("fits a 320px-wide window without sideways scrolling", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test("never shows a verdict, a score or a percentage", async ({ page }) => {
    await page.goto("/");
    expect(bannedWordsIn(await page.locator("body").innerText(), true)).toEqual([]);
  });
});
