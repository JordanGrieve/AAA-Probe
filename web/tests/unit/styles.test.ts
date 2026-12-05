// No dead CSS of two kinds a reader can't see is dead (ENGINEERING.md §4, no dead code): a token
// in tokens.css that nothing reads, and a [role="…"] rule in globals.css for a role no markup
// has. The site's markup and code are src/**/*.tsx and *.ts; its styles are src/app/*.css.
import { readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = resolve(__dirname, "../../src");

function read(pattern: RegExp): string {
  return readdirSync(SRC, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && pattern.test(entry.name))
    .map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8"))
    .join("\n");
}

const TOKENS = readFileSync(join(SRC, "app/tokens.css"), "utf8");
const STYLES = read(/\.css$/);
const CODE = read(/\.tsx?$/);

describe("tokens.css", () => {
  it("declares only tokens something reads", () => {
    const declared = [...TOKENS.matchAll(/^\s*(--[\w-]+):/gm)].map((match) => match[1]!);
    expect(declared.length).toBeGreaterThan(50);
    // Read with var(--name) in a stylesheet or a style prop, or by name from code ("--name").
    const unread = declared.filter((name) => {
      const read = new RegExp(`var\\(${name}(?![\\w-])|["'\`]${name}["'\`]`);
      return !read.test(STYLES) && !read.test(CODE);
    });
    expect(unread).toEqual([]);
  });
});

describe("globals.css", () => {
  it("styles only roles the markup has", () => {
    const styled = [...new Set([...STYLES.matchAll(/\[role="?([a-z]+)"?\]/g)].map((match) => match[1]!))];
    const missing = styled.filter((role) => !new RegExp(`role="${role}"`).test(CODE));
    expect(missing).toEqual([]);
  });
});
