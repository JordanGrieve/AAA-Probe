// The landing page at /, on the built site. The build has no NEXT_PUBLIC_PROBE_API, so the
// scan box says the hosted scan is coming.
import { expect, test } from "@playwright/test";
import { coverageBars, failuresByLevel, measuredBars, topFixes } from "../../src/lib/charts";
import { coverageSummary } from "../../src/lib/coverage";
import { findingAnchor } from "../../src/lib/finding-key";
import { ACTION_SNIPPET, GITHUB_ACTION_URL } from "../../src/lib/links";
import { formatRatio } from "../../src/lib/words";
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

  test("says what Probe measures, what it can't tell you, the ways to use it, and answers questions", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 2 })).toHaveText([
      "What Probe measures",
      "What it can’t tell you",
      "Ways to use it",
      "Before you scan",
      "See what a scan measures on your page",
    ]);
    const measures = page.getByRole("region", { name: "What Probe measures" });
    await expect(measures.getByRole("heading", { level: 3 })).toHaveText([
      "Colours measured from pixels",
      "Every fix checked in the page",
      "Three results of equal weight",
    ]);
    const limits = page.getByRole("region", { name: "What it can’t tell you" });
    await expect(limits.locator(".notice")).toHaveText(
      "An automated scan can't show a page is accessible. It shows what was measured.",
    );
  });

  test("shows each measure beside the example report's own finding, fixes and counts", async ({ page }) => {
    const report = fixtureJson("audit");
    const contrast = report.failed.filter((f) => f.probe === "contrast");
    // Row 1: the contrast failure with the narrowest box, so its crop is large enough to read.
    const narrowest = [...contrast].sort((a, b) => a.box!.width - b.box!.width)[0]!;
    expect(narrowest.text).toBe("Subtle gradient");
    await page.goto("/");
    const measured = page.getByTestId("measured-visual");
    await expect(measured.locator(".crop-image")).toHaveJSProperty("complete", true);
    await expect(measured.getByTestId("crop-outline")).toBeVisible();
    await expect(measured.locator(".measure-facts")).toContainText(
      `${formatRatio(narrowest.ratio)}, below 4.5:1 for AA and 7:1 for AAA`,
    );
    await expect(measured.getByRole("img")).toHaveAccessibleName(
      `Screenshot of the page around the text “${narrowest.text}”, with the element outlined.`,
    );

    // Row 2: the first contrast failure with an AA and an AAA fix: as it is, then each fix.
    const fixed = contrast.find((f) => f.fixes.length === 2)!;
    const visual = page.getByTestId("fix-visual");
    const tiles = visual.locator(".swatch-tile canvas");
    await expect(tiles).toHaveCount(3);
    await expect(tiles.nth(0)).toHaveAttribute("data-ink", fixed.ink);
    await expect(tiles.nth(1)).toHaveAttribute("data-ink", fixed.fixes[0]!.colour);
    await expect(tiles.nth(2)).toHaveAttribute("data-ink", fixed.fixes[1]!.colour);
    await expect(visual.locator(".swatch-title")).toHaveText([
      `Now: ${formatRatio(fixed.ratio)}`,
      `AA fix: ${formatRatio(fixed.fixes[0]!.measuredRatio)}`,
      `AAA fix: ${formatRatio(fixed.fixes[1]!.measuredRatio)}`,
    ]);

    // Row 3: the donut of the three results.
    await expect(page.getByTestId("results-visual").locator(".chart-key li")).toHaveText(
      measuredBars(report).map((b) => `${b.label} ${b.value}`),
    );

    // A row's link opens that finding in the example report.
    await page.getByRole("link", { name: "See this finding in the example report" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/example/audit/" && url.hash === `#${findingAnchor(narrowest)}`);
    await expect(page.locator("section.detail")).toBeVisible();
  });

  test("gives the coverage numbers every report carries, as a bar and as counts", async ({ page }) => {
    const coverage = fixtureJson("audit").coverage;
    const summary = coverageSummary(coverage);
    const [checked, partly, notChecked] = coverageBars(coverage).bars.map((b) => b.value) as [number, number, number];
    await page.goto("/");
    const limits = page.getByRole("region", { name: "What it can’t tell you" });
    await expect(limits.locator(".limits-title")).toHaveText(`WCAG 2.2 at levels A, AA and AAA: ${summary.total} criteria`);
    await expect(limits.locator(".limits-sub")).toHaveText("4.1.1 is obsolete, so it is left out.");
    await expect(limits.locator(".coverage-stat .bar-value")).toHaveText([String(checked), String(partly), String(notChecked)]);
    await expect(limits.locator(".coverage-stat-name")).toHaveText(["Checked", "Partly checked", "Not checked"]);
    // The bar's parts are as long as their counts, out of every criterion.
    const bar = await limits.getByTestId("coverage-bar").evaluate((el) => el.clientWidth);
    const parts = await limits.locator(".coverage-bar .coverage-seg").evaluateAll((all) => all.map((el) => el.getBoundingClientRect().width));
    [checked, partly, notChecked].forEach((n, i) => {
      expect(parts[i], `part ${i}`).toBeCloseTo((bar * n) / summary.total, 0);
    });
  });

  test("links to each way of using Probe, and they open", async ({ page }) => {
    await page.goto("/");
    const ways = page.getByRole("region", { name: "Ways to use it" });
    await expect(ways.getByRole("link", { name: "Set up the Action" })).toHaveAttribute("href", GITHUB_ACTION_URL);
    await expect(ways.locator(".snippet-code")).toHaveText(ACTION_SNIPPET);
    await ways.getByRole("link", { name: "Open a report", exact: true }).click();
    await expect(page).toHaveURL(/\/view\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Probe report viewer");
    await expect(page.getByLabel("Choose report files or a .zip")).toBeVisible();

    await page.goto("/");
    await ways.getByRole("link", { name: "See an example report" }).click();
    await expect(page).toHaveURL(/\/example\/audit\/$/);
    await expect(page.locator("#report-heading")).toHaveText("Report: Audit fixture");
  });

  test("copies the GitHub Action step", async ({ page, context }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto("/");
    const ways = page.getByRole("region", { name: "Ways to use it" });
    await ways.getByRole("button", { name: "Copy, the GitHub Action step" }).click();
    await expect(ways.getByRole("status")).toHaveText("Copied.");
    // The clipboard may hand line ends back as CRLF (Windows).
    expect((await page.evaluate(() => navigator.clipboard.readText())).replace(/\r\n/g, "\n")).toBe(ACTION_SNIPPET);
  });

  test("answers questions in place, the first open, each question a heading", async ({ page }) => {
    await page.goto("/");
    const faq = page.getByRole("region", { name: "Before you scan" });
    const questions = faq.locator("details");
    await expect(questions).toHaveCount(5);
    await expect(questions.first()).toHaveAttribute("open", "");
    await expect(questions.first().locator("p")).toHaveText(
      "No. It means nothing Probe measured failed. 60 of the 86 WCAG 2.2 criteria need a person, and every report lists each one with what to look at.",
    );
    const second = questions.nth(1);
    await expect(second.locator("p")).toBeHidden();
    await second.getByRole("heading", { name: "What does a person still need to check?" }).click();
    await expect(second.locator("p")).toBeVisible();
    // The plus and minus are drawn by CSS and aren't part of the question.
    await expect(faq.getByRole("heading", { level: 3 })).toHaveText([
      "Does a clean scan mean there is nothing left to fix?",
      "What does a person still need to check?",
      "Is the page I scan stored?",
      "Is it free?",
      "Why is a finding in Needs a human?",
    ]);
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
    await expect(page.locator(".hero .eyebrow")).toHaveText("Web accessibility checker");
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
