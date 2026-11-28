// Fails when code switches a check off instead of meeting it (STANDARDS.md, "No switching
// checks off"): a lint or type-check suppression, or a test focused with .only so the rest
// don't run. A rule that is wrong for the whole site is turned off once, with its reason, in
// eslint.config.mjs or stylelint.config.mjs, where a reviewer sees it.
//
// Usage: node scripts/check-suppressions.mjs [folder...]   (default: src tests scripts)
// Prints each match as file:line and exits 1 if there is any.
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const SUPPRESSIONS = [
  { name: "eslint-disable", pattern: /eslint-disable/ },
  { name: "stylelint-disable", pattern: /stylelint-disable/ },
  { name: "@ts-ignore", pattern: /@ts-ignore/ },
  { name: "@ts-nocheck", pattern: /@ts-nocheck/ },
  { name: "@ts-expect-error", pattern: /@ts-expect-error/ },
  { name: "a focused test (.only)", pattern: /\b(test|it|describe)\.only\s*\(/ },
];

const SKIP_FOLDERS = new Set([
  "node_modules",
  "out",
  "out-scan",
  ".next",
  "generated",
  "test-results",
  "playwright-report",
]);
const CHECKED = /\.(ts|tsx|mts|mjs|js|css)$/;
const THIS_FILE = "check-suppressions.mjs";

function* files(folder) {
  for (const name of readdirSync(folder)) {
    const path = join(folder, name);
    if (statSync(path).isDirectory()) {
      if (!SKIP_FOLDERS.has(name)) yield* files(path);
    } else if (CHECKED.test(name) && name !== THIS_FILE) {
      yield path;
    }
  }
}

const folders = process.argv.length > 2 ? process.argv.slice(2) : ["src", "tests", "scripts"];
const found = [];
for (const folder of folders) {
  for (const file of files(folder)) {
    readFileSync(file, "utf8")
      .split("\n")
      .forEach((line, index) => {
        for (const { name, pattern } of SUPPRESSIONS) {
          if (pattern.test(line)) found.push(`${relative(process.cwd(), file)}:${index + 1}: ${name}`);
        }
      });
  }
}

if (found.length > 0) {
  console.error(`${found.length} check${found.length === 1 ? "" : "s"} switched off in the code:`);
  for (const line of found) console.error(`  ${line}`);
  console.error(
    "Meet the rule instead, or change it for the whole site in its config, with the reason (STANDARDS.md).",
  );
  process.exit(1);
}
console.log(`No checks switched off (${folders.join(", ")}).`);
