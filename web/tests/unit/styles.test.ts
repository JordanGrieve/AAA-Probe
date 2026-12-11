// No dead CSS (ENGINEERING.md §4, no dead code): a token in tokens.css that nothing reads, and a
// class in globals.css that no markup has. The site's markup and code are src/**/*.tsx and *.ts;
// its styles are src/app/*.css.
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
const STYLES = read(/\.css$/).replace(/\/\*[\s\S]*?\*\//g, "");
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
  // A link's colour is set once, on the link: a :visited rule outranks the state it meets. One
  // turned the report's current tab white on white once visited (11 December 2026), where no
  // browser test looks: getComputedStyle hides what is visited, and a test's browser forgets it.
  it("never styles a visited link apart", () => {
    expect(STYLES).not.toContain(":visited");
  });

  // A phone's window with the browser's bars hidden (lvh) is taller than the one a page opens in:
  // a scan's band that tall left empty indigo to scroll through. No browser here has bars to
  // hide, so lvh and svh measure the same in a browser test.
  it("never sizes a part to the window with the browser's bars hidden", () => {
    expect(STYLES).not.toContain("lvh");
  });

  it("styles only classes the code writes", () => {
    const styled = [...new Set([...STYLES.matchAll(/\.([a-z][\w-]*)(?=[\s,.:>{[)+~])/g)].map((match) => match[1]!))];
    expect(styled.length).toBeGreaterThan(200);
    // Only strings that could be a list of classes, so a class named as a word in a sentence or a
    // comment doesn't count as written; or the start of one built from a name ("tag-${size}").
    const strings = [...CODE.matchAll(/["'`]([a-z][\w-]*(?: +[a-z][\w-]*)*)["'`]/g)].flatMap((match) =>
      match[1]!.split(/ +/),
    );
    const written = new Set([
      ...strings,
      ...[...CODE.matchAll(/`([a-z][\w -]*)\$\{/g)].flatMap((match) => match[1]!.split(/ +/)),
    ]);
    const unwritten = styled.filter((name) => {
      if (written.has(name)) return false;
      const stems = name.split("-").map((_, index, parts) => `${parts.slice(0, index + 1).join("-")}-\${`);
      return !stems.some((stem) => CODE.includes(stem));
    });
    expect(unwritten).toEqual([]);
  });
});
