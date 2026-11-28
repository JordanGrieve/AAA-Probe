import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildSet, expandZips, type InputFile } from "@/lib/files";
import { fixtureBytes, fixtureJson, fixtureText } from "../fixtures";

/** A fixture report renamed the way a results folder names it, with its screenshot renamed to match. */
function resultsPage(fixture: "audit" | "axe" | "reveal" | "fix-groups", base: string): Record<string, Uint8Array> {
  const report = fixtureJson(fixture);
  const renamed = {
    ...report,
    evidence: report.evidence === null ? null : { ...report.evidence, file: `${base}.jpg` },
  };
  return {
    [`${base}.url`]: strToU8(`${report.target.requestedUrl}\n`),
    [`${base}.exit`]: strToU8("0\n"),
    [`${base}.json`]: strToU8(JSON.stringify(renamed)),
    [`${base}.err`]: strToU8(""),
    [`${base}.jpg`]: fixtureBytes(`${fixture}.jpg`),
  };
}

function entry(files: Record<string, Uint8Array>, name: string): Uint8Array {
  const data = files[name];
  expect(data, name).toBeInstanceOf(Uint8Array);
  return data as Uint8Array;
}

describe("buildSet", () => {
  it("pairs a report with its reflow screenshot too, when it was opened", async () => {
    const set = await buildSet([
      { path: "reflow.json", data: fixtureBytes("reflow.json") },
      { path: "reflow.jpg", data: fixtureBytes("reflow.jpg") },
      { path: "reflow-320.jpg", data: fixtureBytes("reflow-320.jpg") },
    ]);
    expect(set.pages[0]?.reflowScreenshot?.path).toBe("reflow-320.jpg");
    expect(set.notes).toEqual([]);
  });

  it("opens a report without its reflow screenshot, with no crops for those findings", async () => {
    const set = await buildSet([
      { path: "reflow.json", data: fixtureBytes("reflow.json") },
      { path: "reflow.jpg", data: fixtureBytes("reflow.jpg") },
    ]);
    expect(set.pages[0]?.report).not.toBeNull();
    expect(set.pages[0]?.reflowScreenshot).toBeNull();
  });

  it("pairs a report with the screenshot it names", async () => {
    const set = await buildSet([
      { path: "reveal.json", data: fixtureBytes("reveal.json") },
      { path: "reveal.jpg", data: fixtureBytes("reveal.jpg") },
    ]);
    expect(set.notes).toEqual([]);
    expect(set.pages).toHaveLength(1);
    const page = set.pages[0];
    expect(page?.report).toEqual(fixtureJson("reveal"));
    expect(page?.screenshot?.path).toBe("reveal.jpg");
    expect(page?.screenshot?.data).toEqual(fixtureBytes("reveal.jpg"));
    expect(page?.screenshotProblem).toBeNull();
  });

  it("says when the screenshot the report names wasn't opened", async () => {
    const set = await buildSet([{ path: "audit.json", data: fixtureBytes("audit.json") }]);
    expect(set.pages[0]?.screenshot).toBeNull();
    expect(set.pages[0]?.screenshotProblem).toContain("names its screenshot audit.jpg");
  });

  it("prefers the screenshot in the report's own folder", async () => {
    const set = await buildSet([
      { path: "run-a/page-001.json", data: entry(resultsPage("audit", "page-001"), "page-001.json") },
      { path: "run-b/page-001.jpg", data: fixtureBytes("axe.jpg") },
      { path: "run-a/page-001.jpg", data: fixtureBytes("audit.jpg") },
    ]);
    expect(set.pages[0]?.screenshot?.path).toBe("run-a/page-001.jpg");
  });

  it("lists a report from a newer version of WCAG Checker as a page that can't be read, with the reason", async () => {
    const newer = JSON.stringify({ ...fixtureJson("reveal"), schemaVersion: 7 });
    const set = await buildSet([{ path: "new.json", data: strToU8(newer) }]);
    expect(set.pages).toHaveLength(1);
    expect(set.pages[0]?.report).toBeNull();
    expect(set.pages[0]?.problem).toContain("made by a newer version of WCAG Checker (report format 7)");
  });

  it("notes files no report names, and says when there are no reports", async () => {
    const set = await buildSet([{ path: "holiday.jpg", data: fixtureBytes("axe.jpg") }]);
    expect(set.pages).toEqual([]);
    expect(set.notes).toEqual([
      "Left out 1 file that no report names: holiday.jpg.",
      "No WCAG Checker reports were found. Open the .json report (and its screenshot), a folder of them, or a .zip of them.",
    ]);
  });
});

describe("a results folder's zip", () => {
  const unscanned = {
    "page-002.url": strToU8("http://127.0.0.1:59999/\n"),
    "page-002.exit": strToU8("3\n"),
    "page-002.json": strToU8(""),
    "page-002.err": strToU8("Could not load http://127.0.0.1:59999/: net::ERR_CONNECTION_REFUSED\n"),
  };
  const zip = zipSync({ ...resultsPage("audit", "page-001"), ...unscanned, ...resultsPage("axe", "page-010") });

  it("opens every page, in scan order, with unscanned pages and why", async () => {
    const set = await buildSet([{ path: "probe-reports.zip", data: zip }]);
    expect(set.notes).toEqual([]);
    expect(set.pages.map((p) => p.key)).toEqual(["page-001", "page-002", "page-010"]);

    const [first, second, third] = set.pages;
    expect(first?.report?.target.title).toBe("Audit fixture");
    expect(first?.screenshot?.data).toEqual(fixtureBytes("audit.jpg"));
    expect(second?.report).toBeNull();
    expect(second?.unscanned).toEqual({
      url: "http://127.0.0.1:59999/",
      exitCode: "3",
      error: "Could not load http://127.0.0.1:59999/: net::ERR_CONNECTION_REFUSED",
    });
    expect(third?.report?.axe?.failed).toHaveLength(4);
    expect(third?.screenshot?.path).toBe("page-010.jpg");
  });

  it("finds pages inside a folder in the zip, and skips macOS's extra files", async () => {
    const nested = zipSync({
      "probe-reports/": {},
      "probe-reports/page-001.json": entry(resultsPage("reveal", "page-001"), "page-001.json"),
      "probe-reports/page-001.jpg": fixtureBytes("reveal.jpg"),
      "__MACOSX/probe-reports/._page-001.json": strToU8("junk"),
    });
    const set = await buildSet([{ path: "download.zip", data: nested }]);
    expect(set.notes).toEqual([]);
    expect(set.pages).toHaveLength(1);
    expect(set.pages[0]?.key).toBe("probe-reports/page-001");
    expect(set.pages[0]?.screenshot?.path).toBe("probe-reports/page-001.jpg");
  });

  it("says when a zip can't be opened", async () => {
    const { files, notes } = await expandZips([{ path: "broken.zip", data: strToU8("this is not a zip") }]);
    expect(files).toEqual([]);
    expect(notes).toEqual([expect.stringContaining("broken.zip couldn't be opened as a zip")]);
  });

  it("keeps files that aren't zips as they are", async () => {
    const file: InputFile = { path: "reveal.json", data: strToU8(fixtureText("reveal")) };
    expect(await expandZips([file])).toEqual({ files: [file], notes: [] });
  });
});
