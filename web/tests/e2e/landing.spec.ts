// The landing page at /, on the built site. The build has no NEXT_PUBLIC_PROBE_API, so the
// scan box says the hosted scan is coming.
import { expect, test } from "@playwright/test";
import { coverageBars, failuresByLevel, measuredBars, topFixes } from "../../src/lib/charts";
import { coverageSummary } from "../../src/lib/coverage";
import { GITHUB_ACTION_URL } from "../../src/lib/links";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

const LANDING_HEADING = "Measure a page against WCAG 2.2, and see how to fix what fails.";

test.describe("landing page", () => {
  test("leads with the scan box, switched off until the hosted scan is live", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(LANDING_HEADING);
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
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      reached.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "nothing"));
    }
    expect(reached).toEqual([
      "Skip to main content",
      "Probe",
      "Open a report",
      "Example report",
      "GitHub Action",
      "see an example report",
      "the Probe GitHub Action",
      // The preview card beside the box: its one link.
      "Open the example report",
    ]);
  });

  test("previews an example report as a small dashboard, with its real numbers", async ({ page }) => {
    // The example with the most kinds of result, so each part of the ring shows: the audit fixture.
    const report = fixtureJson("audit");
    const top = topFixes(report).bars[0]!;
    await page.goto("/");
    await expect(page.locator(".eyebrow")).toHaveText("Web accessibility checker");
    const preview = page.getByRole("complementary", { name: report.target.title });
    await expect(preview.getByTestId("donut")).toBeVisible();
    await expect(preview.locator(".donut-total")).toHaveText(String(measuredBars(report).reduce((n, b) => n + b.value, 0)));
    await expect(preview.locator(".chart-key li")).toHaveText(measuredBars(report).map((b) => `${b.label} ${b.value}`));
    const levels = preview.getByRole("group", { name: "Failures by WCAG level" });
    await expect(levels.locator(".bar-row")).toHaveText(failuresByLevel(report).map((b) => `${b.label}${b.value}`));
    const fix = preview.getByRole("group", { name: "Fix that clears the most" });
    await expect(fix.locator(".preview-fix-title")).toHaveText(top.label);
    await expect(fix.locator(".preview-fix-why")).toHaveText(top.group.affected);
    await expect(fix.locator(".preview-fix-count")).toHaveText(`${top.value} ${top.value === 1 ? "failure it clears" : "failures it clears"}`);
    await preview.getByRole("link", { name: "Open the example report" }).click();
    await expect(page).toHaveURL(/\/example\/audit\/$/);
    await expect(page.locator("#report-heading")).toHaveText(`Report: ${report.target.title}`);
  });

  test("keeps the header at the top on a wide window, clear of what it scrolls to, and lets it go on a narrow one", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto("/example/audit/");
    const header = page.locator(".site-header");
    await page.mouse.wheel(0, 1500);
    await expect.poll(() => header.evaluate((h) => h.getBoundingClientRect().top)).toBe(0);
    // A link to a heading leaves it below the header, not under it.
    await page.getByRole("navigation", { name: "In this report" }).getByRole("link", { name: "Coverage" }).click();
    const headerBottom = await header.evaluate((h) => h.getBoundingClientRect().bottom);
    await expect.poll(() => page.locator("#coverage-heading").evaluate((h) => h.getBoundingClientRect().top)).toBeGreaterThanOrEqual(headerBottom);

    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto("/");
    await page.mouse.wheel(0, 1500);
    await expect.poll(() => header.evaluate((h) => h.getBoundingClientRect().bottom)).toBeLessThanOrEqual(0);
  });

  test("marks the header link for the page you are on, and names the GitHub link without its arrow", async ({ page }) => {
    const site = page.getByRole("navigation", { name: "Site" });
    await page.goto("/");
    await expect(site.locator("[aria-current]")).toHaveCount(0);
    await page.goto("/example/audit/");
    await expect(site.locator("[aria-current]")).toHaveCount(1);
    await expect(site.getByRole("link", { name: "Example report" })).toHaveAttribute("aria-current", "page");
    await page.goto("/view/");
    await expect(site.getByRole("link", { name: "Open a report" })).toHaveAttribute("aria-current", "page");
    await expect(site.getByRole("link", { name: "GitHub Action", exact: true })).toHaveAttribute("href", GITHUB_ACTION_URL);
  });

  test("keeps every text at 7:1 and focus visible, on the page's own colours", async ({ page }) => {
    await page.goto("/");
    const failures = await page.evaluate(() => {
      // The colour behind an element: the first ancestor with an opaque background.
      const behind = (el: Element | null): string => {
        for (let node = el; node !== null; node = node.parentElement) {
          const bg = getComputedStyle(node).backgroundColor;
          if (bg !== "rgba(0, 0, 0, 0)" && bg !== "transparent") return bg;
        }
        return "rgb(255, 255, 255)";
      };
      const out: { text: string; colour: string; ground: string }[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
        const el = node.parentElement;
        if (el === null || (node.textContent ?? "").trim() === "" || el.closest("[aria-hidden='true'], .visually-hidden, .skip-link") !== null) continue;
        out.push({ text: (node.textContent ?? "").trim().slice(0, 40), colour: getComputedStyle(el).color, ground: behind(el) });
      }
      return out;
    });
    expect(failures.length).toBeGreaterThan(40);
    for (const { text, colour, ground } of failures) {
      expect(contrast(colour, ground), `${text}: ${colour} on ${ground}`).toBeGreaterThanOrEqual(7);
    }
    // Focus: a ring at least 2px thick, 3:1 against the page around it (2.4.13).
    await page.keyboard.press("Tab");
    await page.keyboard.press("Tab");
    const ring = await page.evaluate(() => {
      const s = getComputedStyle(document.activeElement!);
      return { style: s.outlineStyle, width: parseFloat(s.outlineWidth), colour: s.outlineColor };
    });
    expect(ring.style).toBe("solid");
    expect(ring.width).toBeGreaterThanOrEqual(2);
    expect(contrast(ring.colour, "rgb(255, 255, 255)")).toBeGreaterThanOrEqual(3);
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
