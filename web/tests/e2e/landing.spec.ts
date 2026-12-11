// The landing page at /, on the built site. The build has no NEXT_PUBLIC_PROBE_API, so the
// scan box says the hosted scan is coming.
import { expect, test } from "@playwright/test";
import { agentPrompt } from "../../src/lib/agent-prompt";
import { coverageByStatus } from "../../src/lib/coverage";
import { countsFor } from "../../src/lib/derive";
import { findingAnchor } from "../../src/lib/finding-key";
import { formatRatio } from "../../src/lib/words";
import { fixtureJson } from "../fixtures";
import { contrast } from "../contrast";
import { bannedWordsIn } from "../wording";

const LANDING_HEADING = "Find what fails WCAG 2.2 on your page, and the change that fixes it.";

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
      // Nothing is asked of any scanner.
      expect(requests.filter((url) => url.includes("/v1/audits"))).toEqual([]);
    });
  }

  test("has its sections in order, each under a heading", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("heading", { level: 2 })).toHaveText([
      "Where does this stop being easy to read?",
      "What a report tells you, and what it leaves to you",
      "A person still has to check 52 of the 86 criteria",
      "Hand the fixes to your coding agent",
      "Before you scan",
      "See what a scan measures on your page",
    ]);
  });

  test("shows the three results with the example report's own counts and findings", async ({ page }) => {
    const report = fixtureJson("audit");
    const counts = countsFor(report);
    // The failure with both fixes whose background isn't plain white.
    const fixed = report.failed.find((f) => f.fixes.length === 2 && f.ground !== "#ffffff")!;
    expect(fixed.text).toBe("Subtle gradient");
    await page.goto("/");
    const results = page.getByRole("region", { name: /^What a report tells you/ });
    await expect(results.getByRole("heading", { level: 3 })).toHaveText([
      `${counts.failed.total}, Failed`,
      `${counts.needsHuman.total}, Needs a human`,
      `${counts.notTested.total}, Not tested`,
    ]);
    await expect(results).toContainText(`“${fixed.text}” is ${formatRatio(fixed.ratio)}.`);
    const samples = results.getByTestId("fix-visual");
    const inks = await samples.locator("canvas").evaluateAll((all) => all.map((el) => el.getAttribute("data-ink")));
    expect(inks).toEqual([fixed.ink, ...fixed.fixes.map((f) => f.colour)]);
    await expect(samples.locator(".swatch-title")).toHaveText([
      `Now: ${formatRatio(fixed.ratio)}`,
      `AA fix: ${formatRatio(fixed.fixes[0]!.measuredRatio)}`,
      `AAA fix: ${formatRatio(fixed.fixes[1]!.measuredRatio)}`,
    ]);
    // What needs a person: the text on a gradient, in its own place on the screenshot.
    await expect(results.locator(".crop-image")).toHaveJSProperty("complete", true);
    await expect(results.getByTestId("crop-outline")).toBeVisible();

    // A row's link opens that finding in the example report.
    await page.getByRole("link", { name: "See this finding in the example report" }).click();
    await expect(page).toHaveURL((url) => url.pathname === "/example/" && url.hash === `#${findingAnchor(fixed)}`);
    await expect(page.locator("section.detail")).toBeVisible();
  });

  for (const width of [390, 320]) {
    test(`at ${width}px each contrast sample is as wide as its column, drawn at that width`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/");
      const samples = page.getByTestId("fix-visual");
      const column = (await samples.boundingBox())!.width;
      const canvases = samples.locator("canvas");
      await expect(canvases).toHaveCount(3);
      for (const canvas of await canvases.all()) {
        const shown = (await canvas.boundingBox())!.width;
        expect(Math.abs(shown - column)).toBeLessThanOrEqual(1);
        // Drawn at the width it shows, so the picture isn't stretched (and blurred) to fit.
        await expect
          .poll(async () =>
            Math.abs((await canvas.evaluate((el: HTMLCanvasElement) => el.width / window.devicePixelRatio)) - shown),
          )
          .toBeLessThanOrEqual(1);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
  }

  test("draws every criterion, in three groups told apart by shape as well as colour", async ({ page }) => {
    const groups = coverageByStatus(fixtureJson("audit").coverage);
    await page.goto("/");
    const limits = page.getByRole("region", { name: /^A person still has to check/ });
    await expect(limits).toContainText(
      "An automated scan can't show a page is accessible. It shows what was measured.",
    );
    await expect(limits.getByRole("heading", { level: 3 })).toHaveText(
      groups.map((group) => `${group.title}: ${group.criteria.length}`),
    );
    for (const group of groups) {
      const tiles = limits.getByRole("list", { name: group.title, exact: true }).getByRole("listitem");
      await expect(tiles).toHaveText(group.criteria.map((c) => `${c.criterion} ${c.name}`));
    }
    // Solid, striped and empty.
    const looks = await limits.getByRole("list").evaluateAll((lists) =>
      lists.map((list) => {
        const style = getComputedStyle(list.querySelector("li")!);
        return [style.backgroundImage === "none" ? "plain" : "striped", style.backgroundColor];
      }),
    );
    expect(looks).toEqual([
      ["plain", "rgb(55, 48, 163)"],
      ["striped", "rgba(0, 0, 0, 0)"],
      ["plain", "rgb(255, 255, 255)"],
    ]);
    await expect(limits).toContainText("4.1.1 is obsolete, so it is left out.");
  });

  test("shows the start of the example's own prompt for an agent", async ({ page }) => {
    await page.goto("/");
    const agent = page.getByRole("region", { name: "Hand the fixes to your coding agent" });
    const shown = await agent.locator("pre").innerText();
    const whole = agentPrompt(fixtureJson("audit"));
    expect(shown).toContain("# Fix the accessibility problems found on Demo page");
    for (const line of shown.split("\n").slice(1)) expect(whole).toContain(line);
    await agent.getByRole("link", { name: "See the whole prompt in the example report" }).click();
    await expect(page).toHaveURL(/\/example\/$/);
    await expect(page.getByRole("heading", { name: "Give this to your agent" })).toBeVisible();
  });

  test("closes with the way on: an example report, until the hosted scan is live", async ({ page }) => {
    await page.goto("/");
    const closing = page.getByRole("region", { name: "See what a scan measures on your page" });
    await closing.getByRole("link", { name: "See an example report" }).click();
    await expect(page).toHaveURL(/\/example\/$/);
  });

  test("answers questions in place, the first open, each question a heading", async ({ page }) => {
    await page.goto("/");
    const faq = page.getByRole("region", { name: "Before you scan" });
    const questions = faq.getByRole("heading", { level: 3 });
    await expect(questions).toHaveCount(7);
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
      "What does a scan check?",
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
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press("Tab");
      reached.push(await page.evaluate(() => document.activeElement?.textContent?.trim() ?? "nothing"));
    }
    expect(reached).toEqual([
      "Skip to main content",
      "WCAG Checker",
      "Example report",
      "Why not an overlay",
      "see an example report",
    ]);
    // Then the contrast demo: its slider and its two buttons.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("slider", { name: "Text colour" })).toBeFocused();
    for (const name of ["Smallest change for AA", "Smallest change for AAA"]) {
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name, exact: true })).toBeFocused();
    }
  });

  test("the focus ring shows on the indigo bands too", async ({ page }) => {
    await page.goto("/");
    for (const control of [
      page.getByRole("slider", { name: "Text colour" }),
      page.getByRole("button", { name: "Smallest change for AA", exact: true }),
      page.getByRole("button", { name: "Smallest change for AAA", exact: true }),
      page.getByRole("region", { name: "See what a scan measures on your page" }).getByRole("link"),
    ]) {
      await page.keyboard.press("Tab");
      await control.focus();
      const { ring, style, band } = await control.evaluate((el) => ({
        ring: getComputedStyle(el).outlineColor,
        style: getComputedStyle(el).outlineStyle,
        band: getComputedStyle(el.closest(".band")!).backgroundColor,
      }));
      expect(style).toBe("solid");
      expect(contrast(ring, band), `${ring} on ${band}`).toBeGreaterThanOrEqual(3);
    }
  });

  test("on a phone, the scan box's field and button take its full width, one above the other", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    const rows = page.locator(".scan-row");
    await expect(rows).toHaveCount(1);
    for (const row of await rows.all()) {
      const field = (await row.locator("input").boundingBox())!;
      const button = (await row.locator("button").boundingBox())!;
      expect(button.width).toBeCloseTo(field.width, 0);
      expect(button.x).toBeCloseTo(field.x, 0);
      expect(button.y).toBeGreaterThanOrEqual(field.y + field.height);
    }
  });

  test("marks the header link for the page you are on", async ({ page }) => {
    const site = page.getByRole("navigation", { name: "Site" });
    await page.goto("/");
    await expect(site.locator("[aria-current]")).toHaveCount(0);
    await page.goto("/example/audit/");
    await expect(site.locator("[aria-current]")).toHaveCount(1);
    await expect(site.getByRole("link", { name: "Example report" })).toHaveAttribute("aria-current", "page");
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
