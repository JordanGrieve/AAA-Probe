// The hosted scan flow (FRONTEND-PLAN §5) on the build with NEXT_PUBLIC_PROBE_API set
// (out-scan/, npm run build:scan), against the mock API (scripts/mock-api.mjs), which
// playwright.config.ts starts. The submitted address's host name picks what the mock does.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { FAILURE_CODES } from "../../src/lib/scan-api";
import { SCAN_FAILURES, SCAN_STEP_NOTES, SCAN_FAILURE_OPTIONS, SCAN_STOPS } from "../../src/lib/words";
import { contrast } from "../contrast";
import { textColours } from "../ground";
import { bannedWordsIn } from "../wording";

const API = "http://127.0.0.1:3199";
// The audits the mock knows from the start.
const presets = JSON.parse(readFileSync(new URL("../../scripts/mock-api-presets.json", import.meta.url), "utf-8")) as {
  done: Record<"fix-groups" | "audit" | "axe" | "reveal" | "reflow" | "structure" | "alt", string>;
  running: string;
  failed: Record<"blocked-address" | "load-failed" | "site-blocked" | "timeout" | "internal", string>;
  missing: string;
  checks: Record<"done" | "running", { id: string }>;
};
const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

/** Records every text the polite live region shows, in order, across client-side navigation. */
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

async function liveSaid(page: Page): Promise<string[]> {
  return page.evaluate(() => (window as unknown as { liveSaid: string[] }).liveSaid);
}

/** Every GET of an audit the page makes, by the time it was made. */
function auditRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on("request", (request) => {
    if (
      request.method() === "GET" &&
      request.url().startsWith(`${API}/v1/audits/`) &&
      !/\/screenshot(-320)?$/.test(request.url())
    ) {
      urls.push(request.url());
    }
  });
  return urls;
}

/** The scan box, at the top of the landing page. */
function heroBox(page: Page) {
  return page.getByRole("form", { name: "Scan a page" });
}

async function scan(page: Page, address: string) {
  await page.goto("/");
  await heroBox(page).getByLabel("Address of the page to scan").fill(address);
  await heroBox(page).getByRole("button", { name: "Scan" }).click();
}

/** Opens the first finding showing in a findings tab, then its own page. */
async function openFirstFinding(page: Page, tab: "failed" | "needs-human") {
  const finding = page.locator(`#panel-${tab} .finding:visible`).first();
  const opener = finding.getByRole("heading", { level: 3 }).getByRole("button");
  if ((await opener.getAttribute("aria-expanded")) === "false") await opener.click();
  await finding.getByRole("link", { name: /^See the whole finding/ }).click();
}

function idFrom(page: Page): string {
  const id = new URL(page.url()).searchParams.get("id");
  expect(id, `the page's address, ${page.url()}, should carry an id`).not.toBeNull();
  return id as string;
}

test.describe("scan flow", () => {
  test("the address box doesn't offer the person's own homepage, and shows a whole address as its example", async ({
    page,
  }) => {
    await page.goto("/");
    const box = heroBox(page).getByLabel("Address of the page to scan");
    await expect(box).toBeEnabled();
    await expect(box).toHaveAttribute("autocomplete", "off");
    await expect(box).toHaveAttribute("placeholder", "https://example.com/page");
  });

  test("submits, shows each stage, then opens the report at its permalink", async ({ page }) => {
    await recordLiveRegion(page);
    const requests = auditRequests(page);
    await scan(page, "https://example.com/happy-path");

    await expect(page).toHaveURL(new RegExp(`/scan/\\?id=${UUID}$`));
    const id = idFrom(page);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Scanning a page");
    await expect(page.locator(".scan-url")).toHaveText("Page: example.com/happy-path");

    // The current step is marked in words and with aria-current, not by colour alone.
    const steps = page.getByRole("list", { name: "Progress" }).getByRole("listitem");
    await expect(steps).toHaveCount(4);
    await expect(steps).toHaveText([
      "Queued (done)",
      "Starting browser (done)",
      `Loading page (now) ${SCAN_STEP_NOTES["Loading page"]}`,
      `Measuring (next) ${SCAN_STEP_NOTES.Measuring}`,
    ]);
    await expect(page.locator(".scan-steps [aria-current='step']")).toHaveText(/ \(now\) /);

    // The words are for screen readers: on screen, the step's shape says it.
    for (const words of await page
      .locator(".scan-step")
      .getByText(/^\((done|now|next)\)$/)
      .all()) {
      expect((await words.boundingBox())!.width).toBeLessThanOrEqual(1);
    }

    // Done: the report, its screenshot from the API, and the permalink in the address bar.
    const report = page.getByRole("heading", { level: 1, name: "Fix groups fixture" });
    await expect(report).toBeVisible();
    await expect(page).toHaveURL(`/r/?id=${id}`);
    await expect(report).toBeFocused();
    await expect(page.locator("#overview-heading")).toBeVisible();
    const crop = page.locator("img.crop-image").first();
    await expect(crop).toHaveAttribute("src", `${API}/v1/audits/${id}/screenshot`);
    expect(await crop.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

    // Said once per change, not on every poll. The end is said by focus on the report's heading,
    // so the live region empties rather than saying it too.
    expect(await liveSaid(page)).toEqual([
      "Asking the scanner how the scan is going.",
      "Now: Queued.",
      "Now: Starting browser.",
      "Now: Loading page.",
      "Now: Measuring.",
      "",
    ]);
    // The mock moves one step per GET: queued, claimed, starting, loading, measuring, done.
    expect(requests).toHaveLength(6);

    // Polling stopped when the scan was done.
    await page.waitForTimeout(3000);
    expect(requests).toHaveLength(6);

    // The report's tabs and filters live in the address next to the id.
    await page
      .getByRole("navigation", { name: "In this report" })
      .getByRole("link", { name: /^Not tested/ })
      .click();
    await expect(page).toHaveURL(`/r/?id=${id}&tab=not-tested`);

    // The permalink opens the same report on a fresh load.
    await page.reload();
    await expect(report).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "In this report" }).getByRole("link", { name: /^Not tested/ }),
    ).toHaveAttribute("aria-current", "page");
    await expect(page.getByTestId("report-band").locator(".band-source")).toHaveText(
      "Report · scanned by WCAG Checker's hosted scanner",
    );
    expect(bannedWordsIn(await page.locator("body").innerText(), true)).toEqual([]);
  });

  test("goes back to the earlier scan when the same address is submitted again", async ({ page }) => {
    await scan(page, "https://reveal.test/twice");
    await expect(page.getByRole("heading", { level: 1, name: "Reveal on scroll" })).toBeVisible();
    const first = idFrom(page);
    await scan(page, "https://reveal.test/twice");
    await expect(page.getByRole("heading", { level: 1, name: "Reveal on scroll" })).toBeVisible();
    expect(idFrom(page)).toBe(first);
  });

  for (const code of FAILURE_CODES) {
    test(`says in plain words why a scan failed with ${code}`, async ({ page }) => {
      await recordLiveRegion(page);
      await scan(page, `https://fail-${code}.test/`);
      const heading = page.getByRole("heading", { level: 1 });
      await expect(heading).toHaveText("The scan didn’t finish");
      await expect(page.getByTestId("failure-sentence")).toHaveText(SCAN_FAILURES[code]);
      // How far it got: each step's state in words, and the reason inside the one it stopped at.
      const { done, stopped, notDone } = SCAN_STOPS[code];
      const steps = page.getByRole("list", { name: "How far the scan got" }).getByRole("listitem");
      await expect(steps).toHaveText([
        ...done.map((label) => `${label} (done)`),
        `${stopped} (stopped here) ${SCAN_FAILURES[code]}`,
        ...notDone.map((label) => `${label} (not done)`),
      ]);
      await expect(page.getByText(`Page: fail-${code}.test`, { exact: true })).toBeVisible();
      // What to do about it: a heading under the page's, then each way on with its reason.
      await expect(page.getByRole("heading", { level: 2, name: "What you can do" })).toBeVisible();
      const options = page.locator(".scan-options").getByRole("listitem");
      // A space between each title and its reason, so without the page's styles (reader views,
      // copying) they don't run together.
      await expect(options).toHaveText(SCAN_FAILURE_OPTIONS[code].map(({ title, detail }) => `${title}, ${detail}`));
      // The person was watching, so focus goes to what happened, and that says it: the live
      // region, which spoke the progress, empties rather than saying the heading's words too.
      await expect(heading).toBeFocused();
      // And why: the reason describes the heading, so a screen reader says it with it.
      await expect(heading).toHaveAccessibleDescription(SCAN_FAILURES[code]);
      const spoken = await liveSaid(page);
      expect(spoken.at(-1)).toBe("");
      expect(spoken).not.toContain("The scan didn’t finish.");
      // The two ways to scan are the next Tab stops, then the scanner's own message, in a
      // disclosure closed until asked for.
      const said = page.getByRole("group").filter({ hasText: "What the scanner said" });
      await expect(said.locator("p")).toBeHidden();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("link", { name: "Scan a different address" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(page.getByRole("button", { name: "Scan again" })).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(said.locator("summary")).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(said.locator("p")).toBeVisible();
      await expect(said.locator("p")).not.toHaveText("");
      await expect(page.getByRole("button", { name: "Scan again" })).toBeVisible();
      await expect(page.getByRole("link", { name: "Scan a different address" })).toHaveAttribute("href", "/");
      expect(bannedWordsIn(await page.locator("main").innerText(), true)).toEqual([]);
    });
  }

  test("starts the same address again from a failed scan", async ({ page }) => {
    await scan(page, "https://fail-timeout.test/again");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The scan didn’t finish");
    const first = idFrom(page);
    await page.getByRole("button", { name: "Scan again" }).click();
    await expect(page).not.toHaveURL(new RegExp(first));
    await expect(page).toHaveURL(new RegExp(`/scan/\\?id=${UUID}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The scan didn’t finish");
  });

  test("shows a refused address next to the box, and puts focus back in it", async ({ page }) => {
    await scan(page, "https://invalid-url.test/");
    const box = heroBox(page).getByLabel("Address of the page to scan");
    const problem = page.locator("#scan-problem");
    await expect(problem).toHaveText("Couldn't find a site called invalid-url.test.");
    await expect(page).toHaveURL("/");
    await expect(box).toHaveAttribute("aria-invalid", "true");
    await expect(box).toHaveAccessibleDescription(/^Couldn't find a site called invalid-url\.test\./);
    await expect(box).toBeFocused();

    await box.fill("https://blocked-address.test/");
    await box.press("Enter");
    await expect(problem).toHaveText(
      "blocked-address.test points to a private address, which WCAG Checker doesn't scan.",
    );
    await expect(box).toBeFocused();

    await box.fill("   ");
    await heroBox(page).getByRole("button", { name: "Scan" }).click();
    await expect(problem).toHaveText("Enter the address of the page to scan.");
    await expect(box).toBeFocused();
  });

  test("the landing page's one scan box is linked to from its end, and every id is used once", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("main").getByRole("form")).toHaveCount(1);
    await expect(
      page
        .getByRole("region", { name: "See what a scan measures on your page" })
        .getByRole("link", { name: "Scan a page" }),
    ).toHaveAttribute("href", "#scan-url");
    const ids = await page.locator("[id]").evaluateAll((all) => all.map((el) => el.id));
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  test("says how long to wait when too many scans were started, leaving focus on the button", async ({ page }) => {
    await scan(page, "https://rate-limited.test/");
    const box = heroBox(page).getByLabel("Address of the page to scan");
    await expect(page.locator("#scan-problem")).toHaveText(
      "Too many scans have been started from your address. Try again in 30 seconds.",
    );
    await expect(box).toHaveAccessibleDescription(/^Too many scans/);
    await expect(box).not.toHaveAttribute("aria-invalid");
    await expect(heroBox(page).getByRole("button", { name: "Scan" })).toBeFocused();
  });

  test("says which limit refused a scan: the site's, or everyone's for the day", async ({ page }) => {
    await scan(page, "https://site-limited.test/");
    await expect(page.locator("#scan-problem")).toHaveText(
      "This site has been scanned as many times as WCAG Checker allows in a day. Try again in 2 hours.",
    );
    await heroBox(page).getByLabel("Address of the page to scan").fill("https://daily-limited.test/");
    await heroBox(page).getByRole("button", { name: "Scan" }).click();
    await expect(page.locator("#scan-problem")).toHaveText(
      "WCAG Checker has run as many scans as it can today. Try again in 10 hours.",
    );
  });

  test("sends a fresh bot check token with every scan, and says so when the check refused one", async ({ page }) => {
    const sent: unknown[] = [];
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url() === `${API}/v1/audits`) sent.push(request.postDataJSON());
    });
    await scan(page, "https://bot-check.test/");
    await expect(page.locator("#scan-problem")).toHaveText(
      "WCAG Checker couldn't confirm that a person started this scan. Reload the page and try again.",
    );
    await expect(heroBox(page).getByRole("button", { name: "Scan" })).toBeFocused();

    // The refused token was spent; the next scan carries a new one, which the mock accepts.
    await heroBox(page).getByLabel("Address of the page to scan").fill("https://example.com/bot-check-then-fine");
    await heroBox(page).getByRole("button", { name: "Scan" }).click();
    await expect(page).toHaveURL(new RegExp(`/scan/\\?id=${UUID}$`));
    const tokens = sent.map((body) => (body as { turnstileToken?: string }).turnstileToken);
    expect(tokens).toHaveLength(2);
    expect(tokens.every((token) => typeof token === "string" && /^mock-token-\d+$/.test(token))).toBe(true);
    expect(new Set(tokens).size).toBe(2);
  });

  test("the page for an unknown address has its own scan box", async ({ page }) => {
    const response = await page.goto("/no-such-page/");
    expect(response?.status()).toBe(404);
    // The scan box itself, with its own ids (the home page's box keeps "scan").
    const box = page.getByRole("form", { name: "Scan a page" });
    await expect(box.locator("#lost-url")).toBeVisible();
    await expect(page.locator("#scan-url")).toHaveCount(0);
  });

  test("says so when the scanner is down, and points to the example report", async ({ page }) => {
    await page.route(`${API}/**`, (route) => route.abort("connectionrefused"));
    await scan(page, "https://example.com/down");
    const problem = page.locator("#scan-problem");
    await expect(problem).toContainText(
      "WCAG Checker's scanner can't be reached right now. The scan didn’t start. Try again in a few minutes.",
    );

    // A progress page whose scanner goes away says the same once it has retried.
    await page.goto(`/scan/?id=${presets.running}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The scanner can’t be reached", {
      timeout: 15_000,
    });
    await expect(page.getByRole("link", { name: "see an example report" })).toHaveAttribute("href", "/example/");
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  test("after Try again, the page's heading takes focus, as the button it was on is gone", async ({ page }) => {
    let down = true;
    await page.route(`${API}/**`, (route) => (down ? route.abort("connectionrefused") : route.continue()));
    await page.goto(`/scan/?id=${presets.running}`);
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("The scanner can’t be reached", { timeout: 15_000 });
    down = false;
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(heading).toHaveText("Scanning a page");
    await expect(heading).toBeFocused();
  });

  test("after Try again fails as well, the heading saying so is a new one with focus, so it is read out", async ({
    page,
  }) => {
    await page.route(`${API}/**`, (route) => route.abort("connectionrefused"));
    await page.goto(`/scan/?id=${presets.running}`);
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toHaveText("The scanner can’t be reached", { timeout: 15_000 });
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(heading).toHaveText("Scanning a page");
    const before = await heading.elementHandle();
    await expect(heading).toHaveText("The scanner can’t be reached", { timeout: 15_000 });
    await expect(heading).toBeFocused();
    expect(await before!.evaluate((el) => el.isConnected)).toBe(false);
  });

  test("the tab's name follows what the page shows (2.4.2)", async ({ page }) => {
    for (const [path, title] of [
      [`/scan/?id=${presets.running}`, "Scanning a page"],
      [`/r/?id=${presets.done["fix-groups"]}`, "Fix groups fixture"],
      [`/r/?id=${presets.failed["load-failed"]}`, "The scan didn’t finish"],
      [`/check/?id=${presets.checks.done.id}`, "Pages checked on shop.test"],
    ] as const) {
      await page.goto(path);
      await expect(page).toHaveTitle(`${title} | WCAG Checker`);
    }
  });

  test("says a scan is starting, with the button where it was, on a phone too", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    let answer = () => {};
    const held = new Promise<void>((resolve) => (answer = resolve));
    await page.route(`${API}/v1/audits`, async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/");
    const button = heroBox(page).getByRole("button", { name: "Scan", exact: true });
    const before = await button.boundingBox();
    await scan(page, "https://example.com/slow-to-start");
    await expect(heroBox(page).getByRole("status")).toHaveText("Starting the scan.");
    expect(await button.boundingBox()).toEqual(before);
    answer();
    await expect(page).toHaveURL(/\/scan\//);
  });

  for (const [device, width] of [
    ["a laptop", 1280],
    ["a phone", 390],
  ] as const) {
    test(`a scan starting on ${device}: the word goes, the ring turns in the middle, the name stays`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 844 });
      let answer = () => {};
      const held = new Promise<void>((resolve) => (answer = resolve));
      await page.route(`${API}/v1/audits`, async (route) => {
        await held;
        await route.continue();
      });
      await page.goto("/");
      const button = heroBox(page).getByRole("button", { name: "Scan", exact: true });
      await scan(page, "https://example.com/slow-to-start");
      await expect(heroBox(page).getByRole("status")).toHaveText("Starting the scan.");
      // Still named "Scan" for a screen reader, with nothing of the word left to see.
      await expect(button).toHaveAccessibleName("Scan");
      const drawn = await button.evaluate((el) => {
        const word = [...el.querySelectorAll("*")].find((child) => child.textContent === "Scan");
        const ring = getComputedStyle(el, "::after");
        // The space from each edge of the button to the ring: its offset plus its margin, both
        // resolved to pixels for an absolutely placed box.
        const gap = (offset: string, margin: string) => parseFloat(offset) + parseFloat(margin);
        return {
          wordOpacity: word ? getComputedStyle(word).opacity : "no word",
          ring: ring.content,
          sides: [gap(ring.left, ring.marginLeft), gap(ring.right, ring.marginRight)],
          ends: [gap(ring.top, ring.marginTop), gap(ring.bottom, ring.marginBottom)],
        };
      });
      expect(drawn.wordOpacity).toBe("0");
      expect(drawn.ring).not.toBe("none");
      // As much space each side, and above and below: the ring sits in the middle.
      expect(Math.abs(drawn.sides[0]! - drawn.sides[1]!)).toBeLessThanOrEqual(1);
      expect(Math.abs(drawn.ends[0]! - drawn.ends[1]!)).toBeLessThanOrEqual(1);
      answer();
      await expect(page).toHaveURL(/\/scan\//);
    });
  }

  test("Scan again, refused: the reason is dark on its pale ground, inside the indigo band", async ({ page }) => {
    await page.route(`${API}/v1/audits`, (route) =>
      route.fulfill({
        status: 429,
        headers: { "access-control-allow-origin": "*", "retry-after": "30" },
        contentType: "application/json",
        body: JSON.stringify({ error: "rate-limited", message: "Too many.", limit: "address" }),
      }),
    );
    await page.goto(`/r/?id=${presets.failed["load-failed"]}`);
    await page.getByRole("button", { name: "Scan again" }).click();
    const problem = page.getByRole("alert").filter({ hasText: "Too many scans" });
    await expect(problem).toBeVisible();
    const [words] = await textColours(page, ".scan-problem p");
    expect(contrast(words!.colour, words!.ground)).toBeGreaterThanOrEqual(7);
  });

  test("opens a finished scan from its permalink", async ({ page }) => {
    await page.goto(`/r/?id=${presets.done.audit}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Audit fixture");
    await expect(page.getByRole("heading", { level: 1, name: "Audit fixture" })).toBeVisible();
    await expect(page).toHaveURL(`/r/?id=${presets.done.audit}`);
    // An ordinary page load: focus isn't moved.
    await expect(page.getByRole("heading", { level: 1, name: "Audit fixture" })).not.toBeFocused();
  });

  test("shows the page 320 pixels wide on the Narrow screen tab, with each finding cropped from that screenshot", async ({
    page,
  }) => {
    await page.goto(`/r/?id=${presets.done.reflow}`);
    await page.getByRole("navigation", { name: "In this report" }).getByRole("link", { name: "Narrow screen" }).click();
    await expect(
      page.getByRole("heading", { level: 2, name: "Narrow screen: the page 320 pixels wide" }),
    ).toBeVisible();
    await expect(page.getByTestId("reflow-lead")).toHaveText(
      /^At 320 pixels wide, .* the page was [\d,]+ pixels wide, so it scrolls sideways\.$/,
    );
    const shot = page.getByRole("img", { name: /^Screenshot of the page 320 pixels wide/ });
    await expect(shot).toBeVisible();
    await expect(shot).toHaveAttribute("src", new RegExp(`/v1/audits/${presets.done.reflow}/screenshot-320$`));
    // The screenshot scrolls inside its own box: the report itself doesn't scroll sideways.
    await page.setViewportSize({ width: 320, height: 640 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    await page.setViewportSize({ width: 1280, height: 720 });

    await page.getByTestId("reflow-counts").getByRole("link", { name: "2 failures" }).click();
    await openFirstFinding(page, "failed");
    await expect(page.locator(".detail-where h3")).toHaveText("Where it is on the page, 320 pixels wide");
    await expect(page.locator(".detail-where img")).toHaveAttribute("src", /\/screenshot-320$/);
  });

  test("shows the page's headings and landmarks on the Page structure tab", async ({ page }) => {
    await page.goto(`/r/?id=${presets.done.structure}`);
    await page
      .getByRole("navigation", { name: "In this report" })
      .getByRole("link", { name: "Page structure" })
      .click();
    await expect(
      page.getByRole("heading", { level: 2, name: "How the page is laid out for a screen reader" }),
    ).toBeVisible();
    await expect(page.getByTestId("structure-lead")).toHaveText("The page has 7 headings and 5 landmarks.");
    const outline = page.getByRole("list", { name: "Headings" });
    await expect(outline.getByRole("listitem").first()).toContainText("H1 Structure fixture");
    await expect(outline).toContainText("(no text)");
    await expect(page.getByRole("list", { name: "Landmarks" }).getByRole("listitem")).toHaveCount(5);
    await expect(
      page.locator("#structure").getByRole("link", { name: /^It is a level 4 heading straight after a level 2/ }),
    ).toBeVisible();
    await page.getByTestId("structure-counts").getByRole("link").click();
    await expect(page).toHaveURL(/tab=needs-human/);
  });

  test("lists the alt text alerts in Needs a human, filtered by the alt text check, each with its crop", async ({
    page,
  }) => {
    await page.goto(`/r/?id=${presets.done.alt}&tab=needs-human&probe=alt`);
    await expect(page.locator("#findings .filter-status")).toContainText("found by WCAG Checker's alt text check");
    const rows = page.locator("#panel-needs-human .finding:visible");
    await expect(rows).toHaveCount(7);
    await expect(page.locator("#panel-needs-human")).toContainText("Alt text may not say what the picture shows");
    await openFirstFinding(page, "needs-human");
    await expect(page.locator(".detail-where h3")).toHaveText("Where it is on the page");
    await expect(page.locator(".detail-where img")).toHaveAttribute(
      "src",
      new RegExp(`/v1/audits/${presets.done.alt}/screenshot$`),
    );
    await expect(page.getByRole("region").getByText(/^Its alt text is “IMG_1234\.jpg”, a file name/)).toBeVisible();
  });

  test("sends a permalink of a scan still running to its progress page", async ({ page }) => {
    await page.goto(`/r/?id=${presets.running}`);
    await expect(page).toHaveURL(`/scan/?id=${presets.running}`);
    await expect(page.locator(".scan-steps [aria-current='step']")).toHaveText(
      `Loading page (now) ${SCAN_STEP_NOTES["Loading page"]}`,
    );
  });

  test("says there is no such scan for an unknown permalink", async ({ page }) => {
    for (const id of [presets.missing, "not-a-uuid"]) {
      await page.goto(`/r/?id=${id}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText("No scan with this id");
      await expect(page.getByRole("link", { name: "Start a new scan" })).toHaveAttribute("href", "/");
    }
    await page.goto("/r/");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("No scan named");
  });

  test("shows a failed scan from its permalink", async ({ page }) => {
    await page.goto(`/r/?id=${presets.failed["load-failed"]}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("The scan didn’t finish");
    await expect(page.getByTestId("failure-sentence")).toHaveText(SCAN_FAILURES["load-failed"]);
    // An ordinary page load, so focus stays put, and the live region says what the page came to.
    await expect(page.getByRole("heading", { level: 1 })).not.toBeFocused();
    await expect(page.locator(".scan-page [aria-live='polite']")).toHaveText("The scan didn’t finish.");
  });

  test("every scan page in the self-audit (.github/scripts/self-audit-urls.txt) shows what it is there for", async ({
    page,
  }) => {
    const urls = readFileSync(new URL("../../../.github/scripts/self-audit-urls.txt", import.meta.url), "utf-8");
    const paths = urls
      .split("\n")
      .map((line) => line.trim())
      .filter((line) => line.startsWith("http://127.0.0.1:8001/"))
      .map((line) => line.replace("http://127.0.0.1:8001", ""));
    expect(paths).toEqual([
      "/",
      `/scan/?id=${presets.running}`,
      `/scan/?id=${presets.done["fix-groups"]}`,
      `/r/?id=${presets.done.axe}`,
      `/r/?id=${presets.failed["load-failed"]}`,
      `/check/?id=${presets.checks.done.id}`,
      `/check/?id=${presets.checks.running.id}`,
    ]);
    const expected = [
      "Find what fails WCAG 2.2 on your page, and the change that fixes it.",
      "Scanning a page",
      "Fix groups fixture",
      "axe fixture",
      "The scan didn’t finish",
      "23 failures across 4 pages on shop.test",
      "Checking pages",
    ];
    for (const [index, path] of paths.entries()) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 }), path).toHaveText(expected[index] as string);
      if (path === `/r/?id=${presets.failed["load-failed"]}`) {
        await expect(page.getByTestId("failure-sentence")).toBeVisible();
      }
    }
    // The finished check shows a page that couldn't be scanned; the running one, its pages so far.
    await page.goto(`/check/?id=${presets.checks.done.id}`);
    await expect(page.getByRole("table").getByText("Couldn’t be scanned.")).toBeVisible();
    await page.goto(`/check/?id=${presets.checks.running.id}`);
    await expect(page.getByRole("list", { name: "Pages" }).getByRole("listitem")).toHaveCount(5);
  });

  test("a failed scan's options keep their layout where the browser drops content's alternative text", async ({
    page,
  }) => {
    // Safari before 17.4 and Firefox before 128 drop a whole `content: … / ""` declaration. The
    // stylesheet is served here without that one declaration, as they read it: the plain
    // `content` before it must still draw the number, or each title falls into its narrow column.
    let removed = 0;
    await page.route("**/*.css", async (route) => {
      const response = await route.fetch();
      const css = (await response.text()).replace(/content:\s*counter\(scan-option\)\s*\/\s*""\s*;?/g, () => {
        removed++;
        return "";
      });
      await route.fulfill({ response, body: css });
    });
    await page.goto(`/r/?id=${presets.failed["load-failed"]}`);
    const options = page.locator(".scan-options").getByRole("listitem");
    await expect(options).toHaveCount(2);
    expect(removed).toBeGreaterThan(0);
    for (const option of await options.all()) {
      const title = await option.locator("span").first().boundingBox();
      const detail = await option.locator("span").last().boundingBox();
      expect(title?.x).toBe(detail?.x);
    }
  });

  test("opening what the scanner said keeps a failed scan's buttons on the right", async ({ page }) => {
    await page.goto(`/r/?id=${presets.failed["site-blocked"]}`);
    const button = page.getByRole("button", { name: "Scan again" });
    const before = await button.boundingBox();
    await page.getByText("What the scanner said").click();
    await expect(page.locator("details p")).toBeVisible();
    expect(before).not.toBeNull();
    expect((await button.boundingBox())?.x).toBe(before?.x);
  });

  test("a failed scan's page fits a 320px-wide window", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/r/?id=${presets.failed["site-blocked"]}`);
    await expect(page.getByRole("heading", { level: 2, name: "What you can do" })).toBeVisible();
    await page.getByText("What the scanner said").click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });

  test("the progress page fits a 320px-wide window", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 640 });
    await page.goto(`/scan/?id=${presets.running}`);
    await expect(page.locator(".scan-steps [aria-current='step']")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  });
});
