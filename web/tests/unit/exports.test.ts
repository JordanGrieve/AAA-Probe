// No dead exports in src/lib (ENGINEERING.md §4): every value a module exports (a const, a
// function, a class) is used by another file, in the site, its tests or its scripts. One used
// only in its own file is not exported; one used nowhere is deleted. Types are left out: a type
// in an exported function's signature may be exported for its callers to name.
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = resolve(__dirname, "../..");
const LIB = join(WEB, "src/lib");

/** Every source file under `dir`, as its path. */
function sources(dir: string): string[] {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(ts|tsx|mjs)$/.test(entry.name))
    .map((entry) => join(entry.parentPath, entry.name));
}

/** The names of the values `text` exports. */
function exportedValues(text: string): string[] {
  return [...text.matchAll(/^export (?:async )?(?:const|let|function\*?|class) ([A-Za-z_$][\w$]*)/gm)].map(
    (match) => match[1]!,
  );
}

describe("exportedValues", () => {
  it("names consts, functions and classes, not types", () => {
    const text = [
      "export const A = 1;",
      "export async function b() {}",
      "export function c() {}",
      "export class D {}",
      "export type E = string;",
      "export interface F {}",
      "const g = 2;",
    ].join("\n");
    expect(exportedValues(text)).toEqual(["A", "b", "c", "D"]);
  });
});

describe("src/lib", () => {
  it("exports only values another file uses", () => {
    const files = [...sources(join(WEB, "src")), ...sources(join(WEB, "tests")), ...sources(join(WEB, "scripts"))];
    const texts = new Map(files.map((file) => [file, readFileSync(file, "utf8")]));
    const unused: string[] = [];
    for (const file of sources(LIB)) {
      for (const name of exportedValues(texts.get(file) ?? "")) {
        const word = new RegExp(`(?<![\\w$])${name.replace(/\$/g, "\\$")}(?![\\w$])`);
        const elsewhere = [...texts].some(([other, text]) => other !== file && word.test(text));
        if (!elsewhere) unused.push(`${relative(WEB, file).replaceAll("\\", "/")}: ${name}`);
      }
    }
    expect(unused).toEqual([]);
  });
});
