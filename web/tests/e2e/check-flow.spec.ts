// A check of several pages (FRONTEND-PLAN §5, GET /v1/checks/{id}) on the build with the scanner
// switched on (out-scan/), against the mock API (scripts/mock-api.mjs): the scan box's opt-in,
// the progress at /check/?id=, and the overview once every page is done. The submitted address's
// host name picks what the mock's check finds; the preset checks exist from the start.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import {
  SCAN_FAILURES,
  SCAN_HINT,
  SCAN_NOTICE,
  checkCountedText,
  checkFixesLead,
  foundInText,
  stoppedByText,
} from "../../src/lib/words";
import { shownAddress } from "../../src/lib/overview";
import { groundOf, inkOf } from "../pixels";
import { bannedWordsIn } from "../wording";

const API = "http://127.0.0.1:3199";
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

interface PresetCheck {
  id: string;
  audits: { id: string; url: string; fixture?: string; failure?: string }[];
}
const presets = JSON.parse(readFileSync(new URL("../../scripts/mock-api-presets.json", import.meta.url), "utf-8")) as {
  checks: Record<"done" | "running" | "menu" | "site-limited" | "unread", PresetCheck>;
};
const checks = presets.checks;

/** Records every text the polite live region shows, in order. */
async function recordLiveRegion(page: Page) {
  await page.addInitScript(() => {
    const said: string[] = [];
    (window as unknown as { liveSaid: string[] }).liveSaid = said;
    let last: string | null = null;
    new MutationObserver(() => {
      const region = document.querySelector(".scan-page [aria-live='polite']");
      const text = region?.textContent ?? null;
      if (text !== null && text !== last) said.push(text);
      last = text;
    }).observe(document, { subtree: true, childList: true, characterData: true });
  });
}

/** Every POST to /v1/audits, as the JSON sent. */
function submissions(page: Page): Record<string, unknown>[] {
  const sent: Record<string, unknown>[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url() === `${API}/v1/audits`) sent.push(request.postDataJSON());
  });
  return sent;
}

function heroBox(page: Page) {
  return page.getByRole("form", { name: "Scan a page" });
}

const OPT_IN = "Also check up to 4 more pages from this site";

test.describe("check of several pages", () => {
  test("every scan box has the opt-in, unticked, tied to its own label by its own id", async ({ page }) => {
    await page.goto("/");
    const hero = heroBox(page).getByRole("checkbox", { name: OPT_IN });
    await expect(hero).not.toBeChecked();
    await expect(hero).toHaveAttribute("id", "scan-pages");
    await page.goto("/no-such-page/");
    const lost = page.getByRole("form", { name: "Scan a page" }).getByRole("checkbox", { name: OPT_IN });
    await expect(lost).not.toBeChecked();
    await expect(lost).toHaveAttribute("id", "lost-pages");
  });

  test("left unticked, a scan is sent and shown exactly as before", async ({ page }) => {
    const sent = submissions(page);
    await page.goto("/");
    await expect(page.locator("#scan-hint")).toHaveText(SCAN_HINT);
    await heroBox(page).getByLabel("Address of the page to scan").fill("https://example.com/check-unticked");
    await heroBox(page).getByRole("button", { name: "Scan" }).click();
    await expect(page).toHaveURL(new RegExp(`/scan/\\?id=${UUID}$`));
    expect(sent).toHaveLength(1);
    expect(Object.keys(sent[0] ?? {}).sort()).toEqual(["turnstileToken", "url"]);
  });

  test("ticked from the keyboard, it asks for five pages and opens the check, which says each change once", async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await recordLiveRegion(page);
    const sent = submissions(page);
    await page.goto("/");
    const address = heroBox(page).getByLabel("Address of the page to scan");
    await address.fill("https://example.com/check-happy");
    // The field, the button, then the opt-in; Space ticks it.
    await page.keyboard.press("Tab");
    await expect(heroBox(page).getByRole("button", { name: "Scan" })).toBeFocused();
    await page.keyboard.press("Tab");
    const optIn = heroBox(page).getByRole("checkbox", { name: OPT_IN });
    await expect(optIn).toBeFocused();
    await page.keyboard.press("Space");
    await expect(optIn).toBeChecked();
    // Ticking it changes nothing on the page but the tick.
    await expect(page.locator("#scan-hint")).toHaveText(SCAN_HINT);
    await address.press("Enter");

    await expect(page).toHaveURL(new RegExp(`/check/\\?id=${UUID}$`));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ url: "https://example.com/check-happy", pages: 5 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Checking pages");
    const list = page.getByRole("list", { name: "Pages" }).getByRole("listitem");
    await expect(list).toHaveCount(1);
    await expect(list.first()).toContainText("example.com/check-happy");
    // The others appear once the first page is done.
    await expect(list).toHaveCount(5, { timeout: 30_000 });
    await expect(list.nth(1)).toContainText("example.com/products/");

    // Done: the overview, its heading focused, as the person was waiting on this page.
    const heading = page.getByRole("heading", { level: 1, name: / on example\.com$/ });
    await expect(heading).toBeVisible({ timeout: 30_000 });
    await expect(heading).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`/check/\\?id=${UUID}$`));
    expect(await page.evaluate(() => (window as unknown as { liveSaid: string[] }).liveSaid)).toEqual([
      "Asking the scanner how the check is going.",
      "The first page: Queued.",
      "The first page: Loading.",
      "The first page: Measuring.",
      "1 of 5 pages finished.",
      "Every page is finished. Fetching their reports.",
      "",
    ]);
    // Polling stopped with the check.
    const asked: string[] = [];
    page.on("request", (request) => request.url().includes("/v1/checks/") && asked.push(request.url()));
    await page.waitForTimeout(3000);
    expect(asked).toEqual([]);
    // The next Tab goes on from the heading into the overview: the first page's report.
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Open the report for example.com/check-happy" })).toBeFocused();
  });

  test("a finished check shows the totals, one row per page with its report, and where the pages came from", async ({
    page,
  }) => {
    await recordLiveRegion(page);
    await page.goto(`/check/?id=${checks.done.id}`);
    const heading = page.getByRole("heading", { level: 1, name: / on shop\.test$/ });
    await expect(heading).toBeVisible();
    // An ordinary page load: focus isn't moved, and the live region says what the page came to.
    await expect(heading).not.toBeFocused();
    await expect(page.locator(".scan-page [aria-live='polite']")).toHaveText(
      "The check is done. The overview is below.",
    );

    await expect(page.getByText("Counted across the 4 pages whose reports could be read, of 5 checked.")).toBeVisible();
    await expect(page.getByText(/^WCAG Checker found \d+ failures in what it measured\./)).toBeVisible();
    await expect(page.getByText(foundInText("sitemap"))).toBeVisible();
    await expect(page.getByText(/^Fewer pages were checked/)).toHaveCount(0);
    // What every report says it is not (HANDOFF §10), with the totals.
    await expect(page.locator(".check-overview").getByText(SCAN_NOTICE, { exact: true })).toBeVisible();

    const table = page.getByRole("table", { name: "Each page checked, with its counts and a link to its own report" });
    const rows = table.locator("tbody").getByRole("row");
    await expect(rows).toHaveCount(5);
    for (const [index, audit] of checks.done.audits.entries()) {
      const row = rows.nth(index);
      await expect(row.getByRole("rowheader").locator(".check-page-name")).toHaveText(shownAddress(audit.url));
      const link = row.getByRole("link");
      await expect(link).toHaveAttribute("href", `/r/?id=${audit.id}`);
      await expect(link).toHaveAccessibleName(
        `${audit.failure === undefined ? "Open the report" : "See why"} for ${shownAddress(audit.url)}`,
      );
    }
    // The page that failed says so, with the reason, where its counts would be.
    const failed = rows.nth(3);
    await expect(failed).toContainText(`Couldn’t be scanned. ${SCAN_FAILURES.timeout}`);
    await expect(table.locator("tfoot").getByRole("rowheader")).toHaveText("All 4 pages counted");
    expect(bannedWordsIn(await page.getByRole("main").innerText(), true)).toEqual([]);
  });

  test("merges what to fix first across the pages, level A first, each linking to the pages it is on", async ({
    page,
  }) => {
    await page.goto(`/check/?id=${checks.done.id}`);
    const section = page.getByRole("region", { name: "What to fix first, across the pages" });
    const fixes = section.getByRole("listitem").filter({ has: page.getByRole("heading", { level: 3 }) });
    await expect(fixes.first().getByRole("heading", { level: 3 })).toContainText("image-alt");
    await expect(fixes.first()).toContainText("On 1 of 4 pages · clears 2 failures");
    // The reflow rule fails on the about page (2) and the contact page (1): one fix, two pages.
    const shared = fixes.filter({ hasText: "Content runs past the right edge at 320px wide" });
    await expect(shared).toHaveCount(1);
    await expect(shared).toContainText("On 2 of 4 pages · clears 3 failures");
    const links = shared.getByRole("link");
    await expect(links.first()).toHaveAttribute("href", `/r/?id=${checks.done.audits[2]?.id}&tab=fix-first`);
    await expect(links).toHaveText(["shop.test/about/ (2 failures)", "shop.test/contact/ (1 failure)"]);
    // The levels never go back up: every A before every AA before every AAA.
    const levels = await fixes
      .getByRole("heading", { level: 3 })
      .evaluateAll((all) => all.map((h) => /Level (AAA|AA|A)$/.exec(h.textContent ?? "")?.[1] ?? ""));
    const rank = levels.map((level) => ["A", "AA", "AAA"].indexOf(level));
    expect(rank).not.toContain(-1);
    expect(new Set(rank).size).toBeGreaterThan(1);
    expect(rank).toEqual([...rank].sort((a, b) => a - b));

    // A page's link opens its own report on What to fix first.
    await links.first().click();
    await expect(page).toHaveURL(`/r/?id=${checks.done.audits[2]?.id}&tab=fix-first`);
    await expect(page.getByRole("heading", { level: 1, name: "Reflow fixture" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 2, name: "What to fix first" })).toBeVisible();
  });

  test("says where the pages came from, and when a limit or the scanner kept pages out", async ({ page }) => {
    await page.goto(`/check/?id=${checks.menu.id}`);
    await expect(page.getByText(foundInText("menu"))).toBeVisible();
    await expect(page.getByText("Counted across all 3 pages checked.")).toBeVisible();

    await page.goto(`/check/?id=${checks["site-limited"].id}`);
    await expect(page.getByText(stoppedByText("site") as string)).toBeVisible();

    await page.goto(`/check/?id=${checks.unread.id}`);
    await expect(
      page.getByText(
        "WCAG Checker couldn’t look for more pages on this site this time, so only this page was checked.",
      ),
    ).toBeVisible();
    await expect(page.getByText("Counted on the one page checked.")).toBeVisible();
  });

  test("a check whose first page fails ends with that page alone, and says why no others were looked for", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await page.goto("/");
    await heroBox(page).getByLabel("Address of the page to scan").fill("https://fail-load-failed.test/check");
    await heroBox(page).getByRole("checkbox", { name: OPT_IN }).check();
    await heroBox(page).getByRole("button", { name: "Scan" }).click();
    await expect(page.getByRole("heading", { level: 1, name: /^No page could be read on/ })).toBeVisible({
      timeout: 30_000,
    });
    await expect(page.getByText(foundInText(null, false))).toBeVisible();
    await expect(page.getByText(checkCountedText(0, 1))).toBeVisible();
    // Nothing could be read, so nothing is said to have failed or not: there is nothing to rank,
    // no total row, and no WCAG Checker sentence about failures.
    await expect(page.getByText(checkFixesLead(0, 0))).toBeVisible();
    await expect(page.getByText(/Nothing failed/)).toHaveCount(0);
    await expect(page.getByText(/^WCAG Checker found|^Nothing WCAG Checker measured failed/)).toHaveCount(0);
    await expect(page.getByRole("table").locator("tfoot")).toHaveCount(0);
    await expect(page.locator(".check-overview").getByText(SCAN_NOTICE, { exact: true })).toBeVisible();
  });

  test("a running check lists each page with where it has got to, in words for screen readers", async ({ page }) => {
    await page.goto(`/check/?id=${checks.running.id}`);
    const list = page.getByRole("list", { name: "Pages" }).getByRole("listitem");
    await expect(list).toHaveText([
      "busy.test (Done)",
      "busy.test/news/ (Done)",
      "busy.test/help/ (Measuring)",
      "busy.test/team/ (Queued)",
      "busy.test/jobs/ (Queued)",
    ]);
    // The accessibility tree, not only the text: an aria-hidden on the words would keep the text
    // above and drop the state for a screen reader.
    await expect(page.getByRole("list", { name: "Pages" })).toMatchAriaSnapshot(`
      - list "Pages":
        - listitem: busy.test (Done)
        - listitem: busy.test/news/ (Done)
        - listitem: busy.test/help/ (Measuring)
        - listitem: busy.test/team/ (Queued)
        - listitem: busy.test/jobs/ (Queued)
    `);
    // On screen the shapes say it: the words would crowd the addresses on a phone.
    for (const state of await list.getByText(/^\((Done|Measuring|Queued)\)$/).all()) {
      const box = await state.boundingBox();
      expect(box?.width ?? 0, (await state.textContent()) ?? "").toBeLessThanOrEqual(1);
    }
    await expect(page.locator(".scan-page [aria-live='polite']")).toHaveText("2 of 5 pages finished.");
    await expect(page.getByRole("link", { name: "the link to this check" })).toHaveAttribute(
      "href",
      `/check/?id=${checks.running.id}`,
    );
  });

  test("a page that couldn't be scanned says so on screen, with why, while the check runs", async ({ page }) => {
    await page.route(`${API}/v1/checks/${checks.running.id}`, async (route) => {
      const answer = (await (await route.fetch()).json()) as { audits: Record<string, unknown>[] };
      answer.audits[1] = { ...answer.audits[1], status: "failed", stage: null, failure: { code: "timeout" } };
      await route.fulfill({ json: answer });
    });
    await page.goto(`/check/?id=${checks.running.id}`);
    const failed = page.getByRole("list", { name: "Pages" }).getByRole("listitem").nth(1);
    await expect(failed).toContainText(`(Couldn’t be scanned) ${SCAN_FAILURES.timeout}`);
    const box = await failed.locator(".check-page-state").boundingBox();
    expect(box?.width ?? 0).toBeGreaterThan(1);
  });

  test("in forced colours the page being scanned has a shape of its own, not the waiting ring", async ({ page }) => {
    // With motion on, so the ring turns: under reduced motion it already has a dot.
    await page.emulateMedia({ forcedColors: "active", reducedMotion: "no-preference" });
    await page.goto(`/check/?id=${checks.running.id}`);
    const markers = page.getByRole("list", { name: "Pages" }).locator(".scan-step-marker");
    // busy.test/help/ is being measured, busy.test/team/ waits. Inside the ring, 10px in from its
    // edge: the measured page's dot is drawn there, the waiting page's ring is empty.
    const ground = await groundOf(page);
    expect(await inkOf(markers.nth(2), ground, 10)).toBeGreaterThan(0.2);
    expect(await inkOf(markers.nth(3), ground, 10)).toBeLessThan(0.05);
  });

  test("after Try again, what the check comes to takes focus, as the button it was on is gone", async ({ page }) => {
    test.setTimeout(60_000);
    let down = true;
    await page.route(`${API}/v1/checks/**`, (route) => (down ? route.abort("connectionrefused") : route.continue()));
    await page.goto(`/check/?id=${checks.done.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The scanner can’t be reached", {
      timeout: 30_000,
    });
    // The scanner is back, and the check was already done: the overview opens at once.
    down = false;
    await page.getByRole("button", { name: "Try again" }).click();
    const heading = page.getByRole("heading", { level: 1, name: / on shop\.test$/ });
    await expect(heading).toBeVisible();
    await expect(heading).toBeFocused();
  });

  test("says there is no such check for an unknown id, and when none is named", async ({ page }) => {
    for (const id of ["00000000-0000-4000-8000-000000000404", "not-a-uuid"]) {
      await page.goto(`/check/?id=${id}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("No check with this id");
      await expect(page.getByRole("link", { name: "Start a new scan" })).toHaveAttribute("href", "/");
    }
    await page.goto("/check/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("No check named");
  });

  test("a check's pages fit a 320px-wide window, as a block each once done", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    for (const id of [checks.done.id, checks.running.id]) {
      await page.goto(`/check/?id=${id}`);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expect(page.locator("html")).not.toHaveAttribute("data-view-pending");
      if (id === checks.done.id) await expect(page.locator(".check-blocks")).toBeVisible();
      else await expect(page.getByRole("list", { name: "Pages" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    }
  });
});
