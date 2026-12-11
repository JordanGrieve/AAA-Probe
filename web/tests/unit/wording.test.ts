// Scans the viewer's source for verdict words (HANDOFF §10). The built pages are scanned by
// tests/e2e/example-report.spec.ts, which runs after the build.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { bannedWordsIn } from "../wording";

const SRC = fileURLToPath(new URL("../../src", import.meta.url));
// Generated from the schema, whose descriptions are written for engine developers.
const SKIP = new Set(["generated"]);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(tsx?|css)$/.test(name) ? [path] : [];
  });
}

describe("wording", () => {
  const files = sourceFiles(SRC);

  it("finds the source files", () => {
    expect(files.map((f) => relative(SRC, f).replaceAll("\\", "/"))).toEqual(
      expect.arrayContaining(["components/ReportView.tsx", "components/Findings.tsx", "lib/words.ts"]),
    );
  });

  it.each(files.map((f) => [relative(SRC, f), f]))("%s has no verdict words", (_name, path) => {
    expect(bannedWordsIn(readFileSync(path, "utf-8"), false)).toEqual([]);
  });

  it("catches each banned word", () => {
    expect(bannedWordsIn("This page is compliant.", false)).toHaveLength(1);
    expect(bannedWordsIn("It passes WCAG.", false)).toHaveLength(1);
    expect(bannedWordsIn("Your site is accessible!", false)).toHaveLength(1);
    expect(bannedWordsIn("Accessibility score: 87%", true)).toHaveLength(2);
    expect(bannedWordsIn("Get the AAA badge", false)).toHaveLength(1);
  });

  it("allows WCAG's own criterion names and wording, and nothing around them", () => {
    expect(bannedWordsIn("3.3.8 Accessible Authentication (Minimum)", true)).toEqual([]);
    expect(bannedWordsIn("a person must zoom text to 200% and check", true)).toEqual([]);
    expect(bannedWordsIn("Accessible Authentication: this page is accessible", true)).toHaveLength(1);
    expect(bannedWordsIn("Zoom: 200% of criteria", true)).toHaveLength(1);
  });

  it("allows the report's own notice, which says a scan can't show a page is accessible", () => {
    expect(
      bannedWordsIn("An automated scan can't show a page is accessible. It shows what was measured.", true),
    ).toEqual([]);
  });
});
