// Gives the built 404 page the preload of the display font that every other page has: Next.js
// leaves it out of the not-found page alone, so its headings were drawn in another font and
// then moved as theirs arrived (tests/e2e/layout-shift.spec.ts). Run by both builds, after them.
//   node scripts/preload-404-font.mjs <out folder>
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const out = process.argv[2];
if (out === undefined) throw new Error("Which build? node scripts/preload-404-font.mjs out");
const FONT_PRELOAD = /<link rel="preload"[^>]*as="font"[^>]*>/;
const link = FONT_PRELOAD.exec(readFileSync(join(out, "index.html"), "utf8"))?.[0];
// Said loudly rather than left to a test: without it, the script has nothing to do its job with.
if (link === undefined) throw new Error(`${out}/index.html preloads no font, so there is none to copy to 404.html.`);
const path = join(out, "404.html");
const page = readFileSync(path, "utf8");
if (!FONT_PRELOAD.test(page)) writeFileSync(path, page.replace("</head>", `${link}</head>`));
