// Recording decisions in the built viewer: the control on a finding, the counts, the download,
// and opening a decisions file with the reports. Each test gets a fresh browser profile, so
// nothing kept in localStorage leaks between tests.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { findingKey, fingerprint } from "../../src/lib/finding-key";
import { fixtureBytes, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

const audit = fixtureJson("audit");
const grey = audit.failed[0]!;
const human = audit.needsHuman[0]!;
const PAGE = audit.target.requestedUrl;

async function recordDecision(page: Page, findingId: string, choice: RegExp, note: string) {
  const item = page.locator(`#${findingId}`);
  await item.getByText(/^(Record a decision|Change your decision)$/).click();
  await item.getByRole("radio", { name: choice }).check();
  await item.getByLabel(/^Note \(required\)/).fill(note);
  await item.getByLabel("Your name (optional)").fill("Sam");
  await item.getByRole("button", { name: "Save decision" }).click();
}

async function openWithDecisions(page: Page, decisions: unknown[]) {
  await page.goto("/");
  await page.getByLabel("Choose report files or a .zip").setInputFiles([
    { name: "audit.json", mimeType: "application/json", buffer: Buffer.from(fixtureBytes("audit.json")) },
    { name: "audit.jpg", mimeType: "image/jpeg", buffer: Buffer.from(fixtureBytes("audit.jpg")) },
    {
      name: "probe-decisions.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ decisionsVersion: 1, decisions })),
    },
  ]);
  await expect(page.locator("#report-heading")).toHaveText("Report: Audit fixture");
}

function decision(finding: typeof grey | typeof human, kind: string, extra: Record<string, string> = {}) {
  return {
    page: PAGE,
    key: findingKey(finding),
    fingerprint: fingerprint(finding),
    decision: kind,
    note: "Checked on the real page.",
    date: "2026-11-21",
    ...extra,
  };
}

test("records decisions, counts them, keeps them on reload and downloads them", async ({ page }) => {
  await page.goto("/example/audit/");
  const counts = page.getByTestId("decision-counts");
  await expect(counts).toContainText("of 2 items that need a human, 0 decided and 2 open");

  await recordDecision(page, "finding-failed-1", /^False positive/, "The text sits on a dark photo.");
  const failed = page.locator("#finding-failed-1");
  await expect(failed.locator(".decision-line")).toContainText("Dismissed by your decision: false positive.");
  await expect(failed.locator(".decision-line")).toContainText("The text sits on a dark photo.");
  // Dismissed, never removed: still in the Failed list and count.
  await expect(page.locator('[data-section="failed"] h4')).toHaveText(`Failed (${audit.failed.length})`);

  await recordDecision(page, "finding-needs-human-1", /^Meets/, "Read it against the real card.");
  await expect(counts).toContainText("1 decided and 1 open");
  await expect(counts).toContainText("1 failure dismissed by your decisions");

  // Kept in this browser until downloaded.
  await page.reload();
  await expect(page.locator("#finding-failed-1 .decision-line")).toContainText("Dismissed by your decision");
  await expect(page.getByText("2 changes made in this browser")).toBeVisible();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download probe-decisions.json" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("probe-decisions.json");
  const file = JSON.parse(readFileSync((await download.path())!, "utf-8")) as unknown;
  // Dated today, whatever day the test runs.
  const expected = [
    { ...decision(grey, "false-positive", { note: "The text sits on a dark photo.", by: "Sam" }), date: expect.any(String) },
    { ...decision(human, "meets", { note: "Read it against the real card.", by: "Sam" }), date: expect.any(String) },
  ].sort((a, b) => (a.key < b.key ? -1 : 1));
  expect(file).toEqual({ decisionsVersion: 1, decisions: expected });

  expect(bannedWordsIn(await page.locator("body").innerText(), true)).toEqual([]);
});

test("refuses a decision with no note", async ({ page }) => {
  await page.goto("/example/audit/");
  const item = page.locator("#finding-failed-1");
  await item.getByText("Record a decision").click();
  await item.getByRole("radio", { name: /^Not applicable/ }).check();
  await item.getByRole("button", { name: "Save decision" }).click();
  await expect(item.getByRole("alert")).toHaveText("Write a note saying why: what you checked and what you saw.");
  await expect(item.locator(".decision-line")).toHaveText("Your decision: none recorded.");
});

test("shows the decisions from an opened file, and flags one whose element changed", async ({ page }) => {
  await openWithDecisions(page, [
    decision(grey, "false-positive", { fingerprint: "Grey 777|#888888|#ffffff" }),
    decision(human, "does-not-meet"),
    decision(grey, "false-positive", { key: "text-contrast|p.gone" }),
  ]);

  const stale = page.locator("#finding-failed-1 .decision-line");
  await expect(stale).toContainText("Re-check: this element changed since the decision.");
  await expect(stale).toContainText(`now ${fingerprint(grey)}`);
  await expect(page.locator("#finding-needs-human-1 .decision-line")).toContainText("Your decision: doesn't meet.");
  await expect(page.getByTestId("decision-counts")).toContainText("0 failures dismissed");
  await expect(page.getByTestId("decision-counts")).toContainText("1 decision needs a fresh look");
  const panel = page.locator(".decisions-panel");
  await expect(panel).toContainText("Decisions from probe-decisions.json: 3.");
  await expect(panel.getByRole("heading", { name: "No longer found (1)" })).toBeVisible();
  await expect(panel.locator(".no-longer-found")).toContainText("text-contrast|p.gone");
});

test("says why an invalid decisions file isn't used", async ({ page }) => {
  await openWithDecisions(page, [{ ...decision(grey, "false-positive"), note: "" }]);
  await expect(page.locator(".notes")).toContainText("decisions[0].note is empty");
  await expect(page.locator("#finding-failed-1 .decision-line")).toHaveText("Your decision: none recorded.");
});
