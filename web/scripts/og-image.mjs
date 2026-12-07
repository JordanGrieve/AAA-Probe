// Draws the picture link previews show for the site (public/link-preview.png, 1200 by 630),
// from the site's own tokens, mark and wordmark typeface, so it can be redrawn when they change:
//
//   npm run build && node scripts/og-image.mjs
//
// The build comes first because the wordmark's typeface (Sora) is only on disk once next/font has
// downloaded it into out/. The picture is committed: nothing draws it at build time, so the body
// text is in whatever --font-sans is on the machine that ran this (Segoe UI on Windows).
// Its words are also LINK_PREVIEW's alt in src/lib/site.ts; change both together.
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "@playwright/test";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const media = join(web, "out", "_next", "static", "media");

// next/font names the file it preloads "<hash>-s.p.<hash>.woff2"; Sora is the site's only web font.
const fontFile = readdirSync(media).find((name) => name.includes("-s.p.") && name.endsWith(".woff2"));
if (!fontFile) {
  console.error(`No preloaded font in ${media}. Run "npm run build" first.`);
  process.exit(1);
}
const font = readFileSync(join(media, fontFile)).toString("base64");
const tokens = readFileSync(join(web, "src", "app", "tokens.css"), "utf-8");
const mark = readFileSync(join(web, "src", "app", "icon.svg"), "utf-8");

const html = `<!doctype html>
<html lang="en-GB">
  <head>
    <meta charset="utf-8" />
    <style>
      ${tokens}
      @font-face {
        font-family: "Brand";
        font-weight: 800;
        src: url("data:font/woff2;base64,${font}") format("woff2");
      }
      * {
        box-sizing: border-box;
        margin: 0;
      }
      body {
        width: 1200px;
        height: 630px;
        display: flex;
        flex-direction: column;
        justify-content: space-between;
        padding: 64px 72px 64px 96px;
        border-left: 24px solid var(--color-accent);
        background: var(--color-bg);
        color: var(--color-text);
        font-family: var(--font-sans);
      }
      .brand {
        display: flex;
        align-items: center;
        gap: 20px;
        font: 800 40px "Brand", var(--font-sans);
      }
      .brand svg {
        width: 64px;
        height: 64px;
      }
      h1 {
        max-width: 960px;
        font-size: 68px;
        font-weight: 700;
        line-height: 1.12;
        letter-spacing: -0.01em;
      }
      .foot {
        display: flex;
        justify-content: space-between;
        align-items: baseline;
        font-size: 28px;
        color: var(--color-muted);
      }
      .address {
        color: var(--color-accent);
        font-weight: 700;
      }
    </style>
  </head>
  <body>
    <p class="brand">${mark}<span>WCAG Checker</span></p>
    <h1>Check a web page against WCAG 2.2, and see how to fix what fails.</h1>
    <p class="foot">
      <span>Free. Contrast measured from real pixels.</span>
      <span class="address">www.wcagchecker.dev</span>
    </p>
  </body>
</html>`;

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  await page.setContent(html);
  await page.evaluate(() => document.fonts.ready);
  const out = join(web, "public", "link-preview.png");
  await page.screenshot({ path: out, type: "png" });
  console.log(`Wrote ${out}`);
} finally {
  await browser.close();
}
