// Every page and view of the site, for the browser tests that hold each of them to the same rule
// (fits at 400% zoom, works from the keyboard, is sound HTML). A new page or view goes here, and
// into .github/scripts/self-audit-urls.txt.
import { readFileSync } from "node:fs";
import { expect, type Page } from "@playwright/test";
import { findingAnchor } from "../src/lib/finding-key";
import { fixtureJson } from "./fixtures";

/** On the build without the hosted scan (out/). */
export const PAGES: readonly string[] = [
  "/",
  "/example/",
  "/example/fix-groups/",
  "/example/audit/?tab=fix-first",
  "/example/axe/?tab=fix-first",
  "/example/audit/?tab=failed",
  "/example/axe/?tab=failed",
  "/example/keyboard/?tab=failed",
  "/example/audit/?tab=needs-human",
  "/example/alt/?tab=needs-human",
  "/example/audit/?tab=not-tested",
  "/example/structure/?tab=structure",
  "/example/keyboard/?tab=keyboard",
  "/example/reflow/?tab=reflow",
  "/example/audit/?tab=coverage",
  `/example/audit/#${findingAnchor(fixtureJson("audit").failed[0]!)}`,
  "/example/axe/#finding-button-name%7Cbutton",
  "/accessibility-overlays/",
  "/words/",
  "/privacy/",
  "/accessibility/",
  "/no-such-page/",
];

const presets = JSON.parse(readFileSync(new URL("../scripts/mock-api-presets.json", import.meta.url), "utf-8")) as {
  running: string;
  done: Record<string, string>;
  failed: Record<string, string>;
  missing: string;
  checks: Record<string, { id: string }>;
};

/** On the build with the hosted scan, against the mock API (out-scan/). */
export const SCAN_PAGES: readonly string[] = [
  "/",
  `/scan/?id=${presets.running}`,
  `/r/?id=${presets.done["fix-groups"]}`,
  `/r/?id=${presets.failed["site-blocked"]}`,
  `/r/?id=${presets.missing}`,
  `/check/?id=${presets.checks.done!.id}`,
  `/check/?id=${presets.checks.running!.id}`,
  "/no-such-page/",
];

/** A heading that shows only once a hosted scan's page has what it came for, not its first state. */
const ARRIVED = /^(Scanning a page|Fix groups fixture|The scan didn’t finish|No scan with this id|Checking pages|\d+ )/;

/** Opens a page and waits until it shows what it is for. */
export async function open(page: Page, path: string) {
  await page.goto(path);
  const heading = page.getByRole("heading", { level: 1 });
  if (/^\/(scan|r|check)\//.test(path)) await expect(heading).toHaveText(ARRIVED);
  // A running check names its pages a moment after its heading.
  if (path === `/check/?id=${presets.checks.running!.id}`) {
    await expect(page.getByRole("list", { name: "Pages" })).toBeVisible();
  }
  await expect(heading).toBeVisible();
  // A report's view named in the address shows once React has drawn it; the mark means nothing elsewhere.
  if ((await page.locator(".report").count()) > 0) {
    await expect(page.locator("html")).not.toHaveAttribute("data-view-pending");
  }
}

/**
 * Opens everything on the page that is shut (accordions, disclosures, the filters, the overview's
 * pop-over), so all of it is checked. A pop-over's button has no aria-expanded in the page, only
 * in the accessibility tree, so pop-overs are opened by themselves.
 */
export async function openEverything(page: Page) {
  await page.locator("main").evaluate((main) => {
    for (const button of main.querySelectorAll<HTMLElement>('[aria-expanded="false"]')) {
      // The report's tab bar opens over the page instead of in it: its own tests cover it.
      if (button.getAttribute("aria-controls")?.startsWith("report-tabs") === true) continue;
      if (button.checkVisibility()) button.click();
    }
    for (const details of main.querySelectorAll("details")) details.open = true;
    for (const box of main.querySelectorAll<HTMLElement>("[popover]")) {
      if (!box.matches(":popover-open")) box.showPopover();
    }
  });
}
