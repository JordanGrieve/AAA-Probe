import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { checkReport, parseReportText, SUPPORTED_SCHEMA_VERSION } from "@/lib/report";
import { FIXTURE_NAMES, fixtureJson, fixtureText } from "../fixtures";

const schema = JSON.parse(
  readFileSync(fileURLToPath(new URL("../../../schema/report.schema.json", import.meta.url)), "utf-8"),
) as { properties: { schemaVersion: { const: number } }; required: string[] };

describe("parseReportText", () => {
  it.each(FIXTURE_NAMES)("reads the engine's %s fixture", (name) => {
    const result = parseReportText(fixtureText(name), `${name}.json`);
    expect(result).toEqual({ ok: true, report: fixtureJson(name) });
  });

  it("reads the version the schema declares", () => {
    expect(SUPPORTED_SCHEMA_VERSION).toBe(schema.properties.schemaVersion.const);
  });

  it("rejects a report from a newer version of WCAG Checker, saying so", () => {
    const newer = { ...fixtureJson("reveal"), schemaVersion: 6 };
    const result = checkReport(newer, "page-001.json");
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("This report was made by a newer version of WCAG Checker (report format 6)"),
    });
  });

  it("opens a format 2 report, from before the reflow check, as format 5", () => {
    const { reflow: _gone, structure: _later, images: _alt, ...format2 } = fixtureJson("reflow");
    expect(_alt).not.toBeNull();
    expect(_gone).not.toBeNull();
    expect(_later).not.toBeNull();
    const result = checkReport(JSON.parse(JSON.stringify({ ...format2, schemaVersion: 2 })), "old.json");
    if (!result.ok) throw new Error(result.message);
    expect(result.report.schemaVersion).toBe(5);
    expect(result.report.reflow).toBeNull();
    expect(result.report.structure).toBeNull();
    expect(result.report.images).toBeNull();
  });

  it("opens a format 4 report, from before the alt text alerts, as format 5", () => {
    const { images: _gone, ...format4 } = fixtureJson("alt");
    expect(_gone).not.toBeNull();
    const result = checkReport(JSON.parse(JSON.stringify({ ...format4, schemaVersion: 4 })), "old.json");
    if (!result.ok) throw new Error(result.message);
    expect(result.report.schemaVersion).toBe(5);
    expect(result.report.images).toBeNull();
    expect(result.report.structure).not.toBeNull();
  });

  it("opens a format 3 report, from before the page structure check, as format 5", () => {
    const { structure: _gone, images: _later, ...format3 } = fixtureJson("structure");
    expect(_later).not.toBeNull();
    expect(_gone).not.toBeNull();
    const result = checkReport(JSON.parse(JSON.stringify({ ...format3, schemaVersion: 3 })), "old.json");
    if (!result.ok) throw new Error(result.message);
    expect(result.report.schemaVersion).toBe(5);
    expect(result.report.structure).toBeNull();
    expect(result.report.images).toBeNull();
    expect(result.report.reflow).not.toBeNull();
  });

  it("opens a format 1 report, from before the keyboard and voice checks, as format 5", () => {
    const current = fixtureJson("axe");
    const {
      interaction: _gone,
      reflow: _reflowGone,
      structure: _structureGone,
      images: _imagesGone,
      ...rest
    } = current;
    expect(_imagesGone).not.toBeNull();
    expect(_structureGone).not.toBeNull();
    expect(_reflowGone).not.toBeNull();
    expect(_gone).not.toBeNull();
    const format1 = {
      ...rest,
      schemaVersion: 1,
      fixGroups: current.fixGroups.map(({ rule, ...group }) => ({ ...group, axeRule: rule })),
    };
    const result = checkReport(JSON.parse(JSON.stringify(format1)), "old.json");
    if (!result.ok) throw new Error(result.message);
    expect(result.report.schemaVersion).toBe(5);
    expect(result.report.interaction).toBeNull();
    expect(result.report.images).toBeNull();
    expect(result.report.reflow).toBeNull();
    expect(result.report.structure).toBeNull();
    expect(result.report.fixGroups.map((g) => g.rule)).toEqual(current.fixGroups.map((g) => g.rule));
    expect(result.report.fixGroups.every((g) => !("axeRule" in g))).toBe(true);
  });

  it("rejects a report from an older version of WCAG Checker, saying so", () => {
    const older = { ...fixtureJson("reveal"), schemaVersion: 0 };
    expect(checkReport(older, "page-001.json")).toEqual({
      ok: false,
      message: expect.stringContaining("This report was made by an older version of WCAG Checker (report format 0)"),
    });
  });

  it("rejects a WCAG Checker report from before versions, as older", () => {
    const { schemaVersion: _dropped, ...unversioned } = fixtureJson("reveal");
    expect(_dropped).toBe(5);
    expect(checkReport(unversioned, "old.json")).toEqual({
      ok: false,
      message: expect.stringContaining(
        "was made by an older version of WCAG Checker, from before reports carried a format version",
      ),
    });
  });

  it("says a JSON file that isn't a report isn't one", () => {
    expect(parseReportText('{"name": "my-package"}', "package.json")).toEqual({
      ok: false,
      message: "package.json doesn't look like a WCAG Checker report: it has no report format version.",
    });
    expect(parseReportText("[1, 2]", "list.json")).toMatchObject({ ok: false });
  });

  it("says when the file isn't JSON at all", () => {
    expect(parseReportText("{ not json", "broken.json")).toEqual({
      ok: false,
      message: expect.stringContaining("broken.json isn't valid JSON"),
    });
  });

  it("names the fields a cut-short report is missing", () => {
    const partial: Record<string, unknown> = { ...fixtureJson("reveal") };
    delete partial.fixGroups;
    delete partial.evidence;
    expect(checkReport(partial, "cut.json")).toEqual({
      ok: false,
      message: expect.stringContaining("missing fixGroups, evidence"),
    });
  });

  it("checks every top-level field the schema requires", () => {
    for (const field of schema.required) {
      const report: Record<string, unknown> = { ...fixtureJson("reveal") };
      delete report[field];
      const result = checkReport(report, "r.json");
      expect(result.ok, `removing ${field}`).toBe(false);
    }
  });
});
