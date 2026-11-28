// Recording decisions in the built viewer: the control in a finding's detail, the decision on
// its row in the list, the counts, the download, printing, and opening a decisions file with
// the reports. Each test gets a fresh browser profile, so nothing kept in localStorage leaks
// between tests.
import { readFileSync } from "node:fs";
import { expect, type Locator, type Page, test } from "@playwright/test";
import { type AnyFinding, findingAnchor, findingKey, fingerprint } from "../../src/lib/finding-key";
import { fixtureBytes, fixtureJson } from "../fixtures";
import { bannedWordsIn } from "../wording";

const audit = fixtureJson("audit");
const grey = audit.failed[0]!;
const human = audit.needsHuman[0]!;
const exempt = audit.exempt[0]!;
const PAGE = audit.target.requestedUrl;

/** The finding's row in the findings list. */
function row(page: Page, finding: AnyFinding): Locator {
  return page.locator(`li.finding[data-key="${findingKey(finding).replaceAll('"', '\\"')}"]`);
}

/** The decision control in the finding's detail, opened by its link. */
async function openDetail(page: Page, path: string, finding: AnyFinding): Promise<Locator> {
  await page.goto(`${path}#${findingAnchor(finding)}`);
  const detail = page.locator("section.detail");
  await expect(detail).toHaveAttribute("data-key", findingKey(finding));
  return detail;
}

/** Opens a failed finding's detail from its row, keeping files opened in this page. */
async function detailFromList(page: Page, finding: AnyFinding): Promise<Locator> {
  await page
    .getByRole("navigation", { name: "In this report" })
    .getByRole("link", { name: /^Failed/ })
    .click();
  await row(page, finding).getByRole("link").click();
  const detail = page.locator("section.detail");
  await expect(detail).toHaveAttribute("data-key", findingKey(finding));
  return detail;
}

async function recordDecision(detail: Locator, choice: RegExp, note: string) {
  const control = detail.getByTestId("decision-control");
  await control.getByText(/^(Record a decision|Change your decision)$/).click();
  await control.getByRole("radio", { name: choice }).check();
  await control.getByLabel(/^Note \(required\)/).fill(note);
  await control.getByLabel("Your name (optional)").fill("Sam");
  await control.getByRole("button", { name: "Save decision" }).click();
}

async function openWithDecisions(page: Page, decisions: unknown[]) {
  await page.goto("/view/");
  await page.getByLabel("Choose report files or a .zip").setInputFiles([
    { name: "audit.json", mimeType: "application/json", buffer: Buffer.from(fixtureBytes("audit.json")) },
    { name: "audit.jpg", mimeType: "image/jpeg", buffer: Buffer.from(fixtureBytes("audit.jpg")) },
    {
      name: "probe-decisions.json",
      mimeType: "application/json",
      buffer: Buffer.from(JSON.stringify({ decisionsVersion: 1, decisions })),
    },
  ]);
  await expect(page.locator("#report-heading")).toHaveText("Audit fixture");
}

function decision(finding: AnyFinding, kind: string, extra: Record<string, string> = {}) {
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

test("every failed and needs-a-human detail has the decision control; exempt text has none", async ({ page }) => {
  for (const finding of [grey, human]) {
    const detail = await openDetail(page, "/example/audit/", finding);
    await expect(detail.getByTestId("decision-control")).toBeVisible();
    await expect(detail.getByTestId("decision-control").getByText("Record a decision")).toBeVisible();
  }
  const axeFinding = fixtureJson("axe").axe!.failed[0]!;
  const axeDetail = await openDetail(page, "/example/axe/", axeFinding);
  await expect(axeDetail.getByTestId("decision-control")).toBeVisible();

  const exemptDetail = await openDetail(page, "/example/audit/", exempt);
  await expect(exemptDetail.getByTestId("decision-control")).toHaveCount(0);
});

test("records decisions, shows them on the rows and in the counts, keeps them on reload and downloads them", async ({
  page,
}) => {
  let detail = await openDetail(page, "/example/audit/", grey);
  await recordDecision(detail, /^False positive/, "The text sits on a dark photo.");
  await expect(detail.getByTestId("decision-control").locator(".decision-line")).toContainText(
    "Dismissed by your decision: false positive.",
  );

  detail = await openDetail(page, "/example/audit/", human);
  await recordDecision(detail, /^Meets/, "Read it against the real card.");

  // Back to the list: the rows show the decisions; dismissed, never removed.
  await page.goto("/example/audit/");
  await expect(row(page, grey).getByTestId("decision-status")).toContainText(
    "Dismissed by your decision: false positive.",
  );
  await expect(row(page, grey).getByTestId("decision-status")).toContainText("The text sits on a dark photo.");
  await expect(
    page.getByRole("navigation", { name: "In this report" }).getByRole("link", { name: /^Failed/ }),
  ).toContainText(String(audit.failed.length));
  const counts = page.getByTestId("decision-counts");
  await expect(counts).toContainText("of 4 items that need a human, 1 decided and 3 open");
  await expect(counts).toContainText("1 failure dismissed by your decisions");

  // Kept in this browser until downloaded.
  await page.reload();
  await expect(row(page, grey).getByTestId("decision-status")).toContainText("Dismissed by your decision");
  await expect(page.getByText("2 changes made in this browser")).toBeVisible();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download probe-decisions.json" }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toBe("probe-decisions.json");
  const file = JSON.parse(readFileSync((await download.path())!, "utf-8")) as unknown;
  // Dated today, whatever day the test runs.
  const expected = [
    {
      ...decision(grey, "false-positive", { note: "The text sits on a dark photo.", by: "Sam" }),
      date: expect.any(String),
    },
    { ...decision(human, "meets", { note: "Read it against the real card.", by: "Sam" }), date: expect.any(String) },
  ].sort((a, b) => (a.key < b.key ? -1 : 1));
  expect(file).toEqual({ decisionsVersion: 1, decisions: expected });

  expect(bannedWordsIn(await page.locator("body").innerText(), true)).toEqual([]);
});

test("refuses a decision with no note", async ({ page }) => {
  const detail = await openDetail(page, "/example/audit/", grey);
  const control = detail.getByTestId("decision-control");
  await control.getByText("Record a decision").click();
  await control.getByRole("radio", { name: /^Not applicable/ }).check();
  await control.getByRole("button", { name: "Save decision" }).click();
  await expect(control.getByRole("alert")).toHaveText("Write a note saying why: what you checked and what you saw.");
  await expect(control.locator(".decision-line")).toHaveText("Your decision: none recorded.");
});

test("prints each decision with its note, and none of the decision controls", async ({ page }) => {
  await openWithDecisions(page, [decision(grey, "false-positive", { note: "On a dark photo the scan missed." })]);
  await page.emulateMedia({ media: "print" });
  await expect(row(page, grey).getByTestId("decision-status")).toBeVisible();
  await expect(row(page, grey).getByTestId("decision-status")).toContainText("On a dark photo the scan missed.");
  await expect(page.getByTestId("decision-counts")).toBeVisible();
  await expect(page.locator(".decisions-panel")).toBeHidden();
  await expect(page.locator(".decision-form")).toHaveCount(0);

  // With a detail open, its decision form doesn't print either.
  await page.emulateMedia({ media: "screen" });
  const detail = await detailFromList(page, grey);
  await expect(detail.locator(".decision-form")).toBeVisible();
  await page.emulateMedia({ media: "print" });
  await expect(page.locator(".decision-form")).toBeHidden();
  await expect(row(page, grey).getByTestId("decision-status")).toBeVisible();
});

test("shows the decisions from an opened file, and flags one whose element changed", async ({ page }) => {
  await openWithDecisions(page, [
    decision(grey, "false-positive", { fingerprint: "Grey 777|#888888|#ffffff" }),
    decision(human, "does-not-meet"),
    decision(grey, "false-positive", { key: "text-contrast|p.gone" }),
  ]);

  const stale = row(page, grey).getByTestId("decision-status");
  await expect(stale).toContainText("Re-check: this element changed since the decision.");
  await expect(stale).toContainText(`now ${fingerprint(grey)}`);
  await page
    .getByRole("navigation", { name: "In this report" })
    .getByRole("link", { name: /^Needs a human/ })
    .click();
  await expect(row(page, human).getByTestId("decision-status")).toContainText("Your decision: doesn't meet.");
  await expect(row(page, human).getByTestId("decision-status")).toBeVisible();
  // The counts and the decisions panel are on the overview.
  await page.getByRole("navigation", { name: "In this report" }).getByRole("link", { name: "Overview" }).click();
  await expect(page.getByTestId("decision-counts")).toContainText("0 failures dismissed");
  await expect(page.getByTestId("decision-counts")).toContainText("1 decision needs a fresh look");
  const panel = page.locator(".decisions-panel");
  await expect(panel).toContainText("Decisions from probe-decisions.json: 3.");
  await expect(panel.getByRole("heading", { name: "No longer found (1)" })).toBeVisible();
  await expect(panel.locator(".no-longer-found")).toContainText("text-contrast|p.gone");

  // The detail says the same, with the control to record it again.
  const detail = await detailFromList(page, grey);
  await expect(detail.getByTestId("decision-control")).toContainText(
    "Re-check: this element changed since the decision.",
  );
});

test("says why an invalid decisions file isn't used", async ({ page }) => {
  await openWithDecisions(page, [{ ...decision(grey, "false-positive"), note: "" }]);
  await expect(page.locator(".notes")).toContainText("decisions[0].note is empty");
  await expect(row(page, grey).getByTestId("decision-status")).toHaveCount(0);
});
