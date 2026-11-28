// A hosted scan's report as a .zip to keep (src/lib/report-download.ts): the viewer must open it
// as the same report with its screenshot.
import { unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildSet } from "../../src/lib/files";
import { reportZip, reportZipName } from "../../src/lib/report-download";
import { fixtureBytes, fixtureJson } from "../fixtures";

describe("reportZip", () => {
  const report = fixtureJson("audit");
  const screenshot = fixtureBytes("audit.jpg");

  it("holds the report and the screenshot under the name the report gives it", () => {
    const files = unzipSync(reportZip(report, screenshot).data);
    expect(Object.keys(files).sort()).toEqual(["audit.jpg", "report.json"]);
    expect(JSON.parse(new TextDecoder().decode(files["report.json"]))).toEqual(report);
    expect(files["audit.jpg"]).toEqual(screenshot);
  });

  it("opens in the viewer as the same report, with its screenshot", async () => {
    const zip = reportZip(report, screenshot);
    const set = await buildSet([{ path: zip.name, data: zip.data }]);
    expect(set.pages).toHaveLength(1);
    expect(set.pages[0]?.report).toEqual(report);
    expect(set.pages[0]?.screenshot?.data).toEqual(screenshot);
    expect(set.pages[0]?.screenshotProblem).toBeNull();
  });

  it("holds the reflow screenshot too, and opens with it", async () => {
    const reflow = fixtureJson("reflow");
    const zip = reportZip(reflow, fixtureBytes("reflow.jpg"), fixtureBytes("reflow-320.jpg"));
    expect(Object.keys(unzipSync(zip.data)).sort()).toEqual(["reflow-320.jpg", "reflow.jpg", "report.json"]);
    const set = await buildSet([{ path: zip.name, data: zip.data }]);
    expect(set.pages[0]?.reflowScreenshot?.data).toEqual(fixtureBytes("reflow-320.jpg"));
  });

  it("still holds the report when there is no screenshot to add", () => {
    expect(Object.keys(unzipSync(reportZip(report, null).data))).toEqual(["report.json"]);
  });
});

describe("reportZipName", () => {
  it("names the download by the page's host and the day it was scanned", () => {
    const web = {
      ...report(),
      target: { ...report().target, finalUrl: "https://www.example.com/shop/", scannedAt: "2026-11-25T18:00:00Z" },
    };
    expect(reportZipName(web)).toBe("wcag-checker-www.example.com-2026-11-25.zip");
  });

  it("falls back to 'page' for an address with no host", () => {
    expect(reportZipName(report())).toMatch(/^wcag-checker-page-\d{4}-\d{2}-\d{2}\.zip$/);
  });
});

function report() {
  return fixtureJson("audit");
}
