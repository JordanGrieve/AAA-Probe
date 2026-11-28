// The landing page at /, on the built site. The build has no NEXT_PUBLIC_PROBE_API, so the
// scan box says the hosted scan is coming.
import { expect, test } from "@playwright/test";
import { coverageBars, failuresByLevel, measuredBars, topFixes } from "../../src/lib/charts";
import { coverageSummary } from "../../src/lib/coverage";
import { findingAnchor } from "../../src/lib/finding-key";
import { formatRatio } from "../../src/lib/words";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

const LANDING_HEADING = "Check a web page against WCAG 2.2, and see how to fix what fails.";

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
    // The page to scan isn't the person's own homepage (autocomplete "url"), and the example shows a whole address.
    await expect(box).toHaveAttribute("autocomplete", "off");
    await expect(box).toHaveAttribute("placeholder", "https://example.com/page");
  });

  for (const path of [
    "/scan/?id=00000000-0000-4000-8000-000000000001",
    "/r/?id=00000000-0000-4000-8000-000000000001",
  ]) {
    test(`says the hosted scan isn't available at ${path.split("?")[0]}, and links to the example`, async ({
      page,
    }) => {
      const requests: string[] = [];
      page.on("request", (request) => requests.push(request.url()));
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("Hosted scan");
      await expect(page.locator(".unavailable")).toContainText("The hosted scan isn’t available on this site yet");
      await expect(page.getByRole("link", { name: "See an example report" })).toHaveAttribute("href", "/example/");
      await expect(page.getByRole("link", { name: "open a report file" })).toHaveAttribute("href", "/view/");
      // Nothing is asked of any scanner.
      expect(requests.filter((url) => url.includes("/v1/audits"))).toEqual([]);
    });
  }

  test("says what WCAG Checker measures, what it can't tell you, the ways to use it, and answers questions", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
      "What WCAG Checker measures",
      "What it can’t tell you",
      "Ways to use it",
      "Before you scan",
      "See what a scan measures on your page",
    ]);
    const measures = page.getByRole("region", { name: "What WCAG Checker measures" });
    await expect(measures.getByRole("heading", { level: 3 })).toHaveText([
      "Colours measured from pixels",
      "Every fix checked in the page",
      "Three results of equal weight",
    ]);
    const limits = page.getByRole("region", { name: "What it can’t tell you" });
    // A statement, not a warning: large words with no box behind them.
    const statement = limits.locator(".limits-statement");
    await expect(statement).toHaveText(
      "An automated scan can't show a page is accessible. It shows what was measured.",
    );
    expect(await statement.evaluate((el) => getComputedStyle(el).backgroundColor)).toBe("rgba(0, 0, 0, 0)");
    await expect(limits.locator(".notice")).toHaveCount(0);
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
    await expect(page).toHaveURL((url) => url.pathname === "/example/" && url.hash === `#${findingAnchor(narrowest)}`);
    await expect(page.locator("section.detail")).toBeVisible();
  });

  test("gives the coverage numbers every report carries, as a bar and as counts", async ({ page }) => {
    const coverage = fixtureJson("audit").coverage;
    const summary = coverageSummary(coverage);
    const [checked, partly, notChecked] = coverageBars(coverage).bars.map((b) => b.value) as [number, number, number];
    await page.goto("/");
    const limits = page.getByRole("region", { name: "What it can’t tell you" });
    await expect(limits.locator(".limits-title")).toHaveText(
      `WCAG 2.2 at levels A, AA and AAA: ${summary.total} criteria`,
    );
    await expect(limits.locator(".limits-sub")).toHaveText("4.1.1 is obsolete, so it is left out.");
    await expect(limits.locator(".coverage-stat .bar-value")).toHaveText([
      String(checked),
      String(partly),
      String(notChecked),
    ]);
    await expect(limits.locator(".coverage-stat-name")).toHaveText(["Checked", "Partly checked", "Not checked"]);
    // The bar's parts are as long as their counts, out of every criterion.
    const bar = await limits.getByTestId("coverage-bar").evaluate((el) => el.clientWidth);
    const parts = await limits
      .locator(".coverage-bar .coverage-seg")
      .evaluateAll((all) => all.map((el) => el.getBoundingClientRect().width));
    [checked, partly, notChecked].forEach((n, i) => {
      expect(parts[i], `part ${i}`).toBeCloseTo((bar * n) / summary.total, 0);
    });
    // The results' own colours: checked green, partly checked orange, only a person red (the
    // donut's red and orange). Each at least 3:1 on white; the counts below name them in words.
    const solid = ["rgb(21, 128, 61)", "rgb(163, 84, 10)", "rgb(185, 28, 28)"];
    for (const selector of [".coverage-bar .coverage-seg", ".coverage-key"]) {
      const inks = await limits.locator(selector).evaluateAll((all) =>
        all.map((el) => ({
          colour: getComputedStyle(el).backgroundColor,
          image: getComputedStyle(el).backgroundImage,
        })),
      );
      expect(inks, selector).toEqual(solid.map((colour) => ({ colour, image: "none" })));
    }
    for (const ink of solid) {
      expect(contrast(ink, "rgb(255, 255, 255)"), ink).toBeGreaterThanOrEqual(3);
    }
    // A white line between neighbouring parts, so they never rely on telling two colours apart.
    const edges = await limits
      .locator(".coverage-bar .coverage-seg")
      .evaluateAll((all) =>
        all.slice(1).map((el) => `${getComputedStyle(el).borderLeftWidth} ${getComputedStyle(el).borderLeftColor}`),
      );
    expect(edges).toEqual(["2px rgb(255, 255, 255)", "2px rgb(255, 255, 255)"]);
  });

  test("links to each way of using WCAG Checker, and they open", async ({ page }) => {
    await page.goto("/");
    const ways = page.getByRole("region", { name: "Ways to use it" });
    await expect(ways.getByRole("heading", { level: 3 })).toHaveText(["Scan a page here", "Open a report file"]);
    await ways.getByRole("link", { name: "Open a report", exact: true }).click();
    await expect(page).toHaveURL(/\/view\/$/);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("WCAG Checker report viewer");
    await expect(page.getByLabel("Choose report files or a .zip")).toBeVisible();

    await page.goto("/");
    await ways.getByRole("link", { name: "See an example report" }).click();
    await expect(page).toHaveURL(/\/example\/$/);
    await expect(page.locator("#report-heading")).toHaveText("Demo page");
  });

  test("answers questions in place, the first open, each question a heading", async ({ page }) => {
    await page.goto("/");
    const faq = page.getByRole("region", { name: "Before you scan" });
    const questions = faq.getByRole("heading", { level: 3 });
    await expect(questions).toHaveCount(6);
    // Each question is a heading with a button in it (no heading inside a <summary>, which some
    // screen readers drop), and the button says whether its answer shows.
    await expect(faq.locator("summary")).toHaveCount(0);
    const first = questions.first().getByRole("button");
    await expect(first).toHaveAttribute("aria-expanded", "true");
    const firstAnswer = page.locator(`#${await first.getAttribute("aria-controls")}`);
    await expect(firstAnswer).toHaveText(
      "No. It means nothing WCAG Checker measured failed. 52 of the 86 WCAG 2.2 criteria need a person, and every report lists each one with what to look at.",
    );
    const second = faq.getByRole("button", { name: "What does a person still need to check?" });
    const secondAnswer = page.locator(`#${await second.getAttribute("aria-controls")}`);
    await expect(second).toHaveAttribute("aria-expanded", "false");
    await expect(secondAnswer).toBeHidden();
    await second.click();
    await expect(second).toHaveAttribute("aria-expanded", "true");
    await expect(secondAnswer).toBeVisible();
    await second.click();
    await expect(secondAnswer).toBeHidden();
    // The plus and minus are drawn by CSS and aren't part of the question.
    await expect(questions).toHaveText([
      "Does a clean scan mean there is nothing left to fix?",
      "What does a person still need to check?",
      "Is the page I scan stored?",
      "Is it free?",
      "Will an accessibility overlay or widget fix these for me?",
      "Why is a finding in Needs a human?",
    ]);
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
      "WCAG Checker",
      "Open a report",
      "Example report",
      "see an example report",
      // The preview card beside the box: its one link.
      "Open the example report",
    ]);
  });

  test("on a phone, each scan box's field and button take its full width, one above the other", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const rows = page.locator(".scan-row");
    await expect(rows).toHaveCount(2);
    for (const row of await rows.all()) {
      const field = (await row.locator("input").boundingBox())!;
      const button = (await row.locator("button").boundingBox())!;
      expect(button.width).toBeCloseTo(field.width, 0);
      expect(button.x).toBeCloseTo(field.x, 0);
      expect(button.y).toBeGreaterThanOrEqual(field.y + field.height);
    }
  });

  test("previews an example report as a small dashboard, with its real numbers", async ({ page }) => {
    // The example /example/ shows, with every kind of result, so each part of the ring shows.
    const report = fixtureJson("audit");
    const title = "Demo page";
    const top = topFixes(report).bars[0]!;
    await page.goto("/");
    const hero = page.getByRole("region", {
      name: "Check a web page against WCAG 2.2, and see how to fix what fails.",
    });
    await expect(hero.getByText("Free WCAG 2.2 accessibility checker", { exact: true })).toBeVisible();
    const preview = page.getByRole("complementary", { name: title });
    await expect(preview.getByText("Example report", { exact: true })).toBeVisible();
    await expect(preview.getByTestId("donut")).toBeVisible();
    await expect(preview.locator(".donut-total")).toHaveText(
      String(measuredBars(report).reduce((n, b) => n + b.value, 0)),
    );
    await expect(preview.locator(".chart-key li")).toHaveText(measuredBars(report).map((b) => `${b.label} ${b.value}`));
    const levels = preview.getByRole("group", { name: "Failures by WCAG level" });
    await expect(levels.locator(".bar-row")).toHaveText(failuresByLevel(report).map((b) => `${b.label}${b.value}`));
    const fix = preview.getByRole("group", { name: "Fix that clears the most" });
    await expect(fix.locator(".preview-fix-title")).toHaveText(top.label);
    await expect(fix.locator(".preview-fix-why")).toHaveText(top.group.affected);
    await expect(fix.locator(".preview-fix-count")).toHaveText(
      `${top.value} ${top.value === 1 ? "failure it clears" : "failures it clears"}`,
    );
    await preview.getByRole("link", { name: "Open the example report" }).click();
    await expect(page).toHaveURL(/\/example\/$/);
    await expect(page.locator("#report-heading")).toHaveText(title);
  });

  test("marks the header link for the page you are on", async ({ page }) => {
    const site = page.getByRole("navigation", { name: "Site" });
    await page.goto("/");
    await expect(site.locator("[aria-current]")).toHaveCount(0);
    await page.goto("/example/audit/");
    await expect(site.locator("[aria-current]")).toHaveCount(1);
    await expect(site.getByRole("link", { name: "Example report" })).toHaveAttribute("aria-current", "page");
    await page.goto("/view/");
    await expect(site.getByRole("link", { name: "Open a report" })).toHaveAttribute("aria-current", "page");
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
        if (
          el === null ||
          (node.textContent ?? "").trim() === "" ||
          el.closest("[aria-hidden='true'], .visually-hidden, .skip-link") !== null
        )
          continue;
        out.push({
          text: (node.textContent ?? "").trim().slice(0, 40),
          colour: getComputedStyle(el).color,
          ground: behind(el),
        });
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
