// A screen reader pass with a real NVDA, recorded rather than listened to (ENGINEERING.md §6).
//
// NVDA writes everything it says to its log at the input/output level ("Speaking [...]", the same
// text its Speech Viewer shows), so this needs no ears: it starts NVDA with speech muted, drives a
// visible Chromium through the site with the keyboard, then reads back what NVDA said during each
// step. Windows only (NVDA is). Run from web/, after `npm run build:scan`:
//
//   NVDA=<path to a portable nvda.exe> node scripts/nvda-pass.mjs [--out <file.json>]
//
// It prints what NVDA said in each step beside what a person should hear, and writes the same as
// JSON (by default nvda-pass.json in the system's temp folder, outside the repository). It serves
// out-scan/ on 127.0.0.1:8001 and the mock API on 3199 itself (the scan build's API, whose CORS
// list includes 8001), so those ports must be free. It won't start while any NVDA runs (a second
// one replaces the first), quits only its own at the end, and fails, writing nothing, when NVDA
// recorded nothing (another NVDA replaced it during the run). For about six minutes a Chromium
// window takes the foreground: NVDA only follows the foreground window. Don't type meanwhile.
//
// Setting up NVDA once: download it from https://download.nvaccess.org/, check its signature
// (NV Access Limited), make a portable copy with `nvda_X.exe --create-portable-silent
// --portable-path=<folder>`, and in <folder>/userConfig/nvda.ini set `[speech] synth = silence`
// and `[general] showWelcomeDialogAtStartup = False`.
//
// Two kinds of key. A control's own keys (Tab, Enter) go to the page through Playwright, as a person
// in focus mode presses them. NVDA's reading commands (H for the next heading, D for a landmark,
// the arrows to read on) are pressed for real, through Windows, so NVDA hears them: only while the
// test's own window is in front, checked before each one, so a key never lands in another window.
// The Elements List (NVDA+F7) isn't covered. The log also holds whatever NVDA read before the
// browser took the foreground, so only the steps' own time windows are kept, and the raw log is
// deleted at the end.
import { chromium } from "@playwright/test";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

const NVDA = process.env.NVDA;
if (!NVDA || !existsSync(NVDA)) {
  console.error("Set NVDA to the path of a portable nvda.exe (see this file's header).");
  process.exit(2);
}
const outArg = process.argv.indexOf("--out");
// Outside the repository by default: the file holds what NVDA said, which is for the PR, not git.
const OUT = outArg > 0 ? process.argv[outArg + 1] : join(tmpdir(), "nvda-pass.json");
const LOG = join(tmpdir(), `nvda-pass-${Date.now()}.log`);
const BASE = "http://127.0.0.1:8001";
const CHECK = JSON.parse(readFileSync("scripts/mock-api-presets.json", "utf8")).checks;
// The mock API's scan that failed because the site showed a bot check.
const FAILED_SCAN = JSON.parse(readFileSync("scripts/mock-api-presets.json", "utf8")).failed["site-blocked"];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const clock = (d = new Date()) =>
  [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, "0")).join(":") +
  "." +
  String(d.getMilliseconds()).padStart(3, "0");

// The window NVDA must follow. Windows refuses to hand the foreground to a background process
// unless it has just had input, hence the Alt key-up before SetForegroundWindow.
const FOREGROUND = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class Fg {
  public delegate bool P(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(P cb, IntPtr l);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr x);
}
"@
$found = [IntPtr]::Zero
[void][Fg]::EnumWindows({ param($h, $l)
  $sb = New-Object System.Text.StringBuilder 512; [void][Fg]::GetWindowText($h, $sb, 512)
  if ([Fg]::IsWindowVisible($h) -and $sb.ToString() -like "*Chrome for Testing*") { $script:found = $h; return $false }
  return $true }, [IntPtr]::Zero)
if ($found -ne [IntPtr]::Zero) { [Fg]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero); [void][Fg]::SetForegroundWindow($found) }
`;
const foreground = () =>
  execFileSync("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", FOREGROUND], { stdio: "ignore" });

// NVDA's reading commands, pressed through Windows: one PowerShell, given a key a line, which
// answers "ok", or "lost" without pressing when the test's window isn't the one in front.
const KEYBOARD = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public static class Kb {
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte sc, uint f, UIntPtr x);
}
"@
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $title = New-Object System.Text.StringBuilder 512
  [void][Kb]::GetWindowText([Kb]::GetForegroundWindow(), $title, 512)
  if ($title.ToString() -notlike "*Chrome for Testing*") { [Console]::Out.WriteLine("lost"); continue }
  $keys = @($line.Split(" ") | ForEach-Object { [int]$_ })
  foreach ($k in $keys) { [Kb]::keybd_event($k, 0, $(if ($k -ge 0x21 -and $k -le 0x2E) { 1 } else { 0 }), [UIntPtr]::Zero); Start-Sleep -Milliseconds 30 }
  [array]::Reverse($keys)
  foreach ($k in $keys) { [Kb]::keybd_event($k, 0, $(if ($k -ge 0x21 -and $k -le 0x2E) { 3 } else { 2 }), [UIntPtr]::Zero) }
  [Console]::Out.WriteLine("ok")
}
`;
const KEY = {
  H: [0x48],
  D: [0x44],
  T: [0x54],
  Down: [0x28],
  Escape: [0x1b],
  Top: [0x11, 0x24],
  CellRight: [0x11, 0x12, 0x27],
  CellDown: [0x11, 0x12, 0x28],
};
let keyboard;
let answers;
/** Presses one of NVDA's keys `times` times, waiting each time for what it says. */
async function press(key, times = 1, wait = 1100) {
  keyboard ??= spawn("powershell", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", KEYBOARD]);
  answers ??= createInterface({ input: keyboard.stdout })[Symbol.asyncIterator]();
  for (let i = 0; i < times; i += 1) {
    keyboard.stdin.write(`${KEY[key].join(" ")}\n`);
    const { value } = await answers.next();
    if (value !== "ok") throw new Error(`the test's window lost the foreground before ${key}`);
    await sleep(wait);
  }
}
/** Opens a page and puts NVDA's reading position at its top. */
async function read(page, path, wait = 5000) {
  await page.goto(`${BASE}${path}`);
  await sleep(wait);
  await press("Escape");
  await press("Top");
}

// Each step: what a person would do, and what they should hear.
const STEPS = [
  {
    name: "Landing page opens",
    expect: "The page title, then the page read from the top: the banner, the h1, landmarks named.",
    run: async (page) => {
      await page.goto(`${BASE}/`);
      await sleep(5000);
    },
  },
  {
    name: "First Tab: the skip link, then Enter",
    expect:
      '"Skip to main content, link"; after Enter, the h1: "heading, level 1" and its text; the next Tab lands inside main.',
    run: async (page) => {
      await page.keyboard.press("Tab");
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(1000);
      await page.keyboard.press("Tab");
      await sleep(1500);
    },
  },
  {
    name: "Scan box: the address field, then submit it empty and with a bad address",
    expect: "Its label and hint; the problem read out at once, and the field reported invalid.",
    run: async (page) => {
      await page.locator('input[type="url"]').first().focus();
      await sleep(1800);
      await page.keyboard.press("Enter");
      await sleep(2000);
      await page.keyboard.type("not a url");
      await page.keyboard.press("Enter");
      await sleep(2000);
    },
  },
  {
    name: "Footer's Scan a page link, then Tab",
    expect: "After Enter, the scan box has focus (its label read); Tab goes on to Scan, not the footer.",
    run: async (page) => {
      await page.locator("footer").getByRole("link", { name: "Scan a page" }).focus();
      await sleep(1200);
      await page.keyboard.press("Enter");
      await sleep(1500);
      await page.keyboard.press("Tab");
      await sleep(1500);
    },
  },
  {
    name: "The first question in the FAQ (open when the page loads): close it",
    expect: '"button, expanded", then "collapsed".',
    run: async (page) => {
      await page.locator(".accordion-button").first().focus();
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(1500);
    },
  },
  {
    name: "Narrow window: the Menu button, open, then Escape",
    expect: '"Menu, button, collapsed"; "expanded"; after Escape, back on Menu, collapsed.',
    run: async (page) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(`${BASE}/`);
      await sleep(4000);
      await page.getByRole("button", { name: "Menu" }).focus();
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(1800);
      await page.keyboard.press("Escape");
      await sleep(1800);
      await page.setViewportSize({ width: 1280, height: 800 });
    },
  },
  {
    name: "An example report opens; the In this report links",
    expect: "The report read from its h1; the current tab link says current page.",
    run: async (page) => {
      await page.goto(`${BASE}/example/audit/`);
      await sleep(5000);
      await page.getByRole("navigation", { name: "In this report" }).getByRole("link").first().focus();
      await sleep(1500);
    },
  },
  {
    name: "Findings: press the next level filter",
    expect: "The button, pressed; the new count read out without focus moving.",
    run: async (page) => {
      await page.goto(`${BASE}/example/audit/?tab=failed`);
      await sleep(4000);
      await page.locator("form.filters").getByRole("button", { name: "A only" }).focus();
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(2000);
    },
  },
  {
    name: "Copy the agent prompt",
    expect: '"Copy prompt, button"; then the status "Prompt copied." (NVDA also reads the new name).',
    run: async (page) => {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
      await page.goto(`${BASE}/example/audit/`);
      await sleep(4000);
      await page.getByRole("button", { name: "Copy prompt" }).focus();
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(2000);
    },
  },
  {
    name: "A scan from start to report",
    expect: "Each stage read once as it happens (live region), then the report's h1 when it finishes.",
    run: async (page) => {
      await page.goto(`${BASE}/`);
      await sleep(4000);
      await page.locator('input[type="url"]').first().focus();
      await page.keyboard.type("https://example.com/");
      await page.keyboard.press("Enter");
      await sleep(16000);
    },
  },
  {
    name: "A scan that fails, then Tab through what it offers",
    expect:
      "Each stage once, then the h1 (The scan didn’t finish) and why; Tab: Scan a different address, Scan again, What the scanner said (opened with Enter: expanded).",
    run: async (page) => {
      await page.goto(`${BASE}/`);
      await sleep(4000);
      await page.locator('input[type="url"]').first().focus();
      await page.keyboard.type("https://fail-site-blocked.test/");
      await page.keyboard.press("Enter");
      await page.getByRole("heading", { name: "The scan didn’t finish" }).waitFor();
      await sleep(3000);
      for (let i = 0; i < 3; i += 1) {
        await page.keyboard.press("Tab");
        await sleep(1500);
      }
      await page.keyboard.press("Enter");
      await sleep(1500);
    },
  },
  {
    name: "A failed scan's page opens from its link",
    expect:
      "The h1, the page's address, then the steps as a list: each with its state, and why it stopped inside the one it stopped at; then what to do.",
    run: async (page) => {
      await page.goto(`${BASE}/r/?id=${FAILED_SCAN}`);
      await sleep(14000);
    },
  },
  {
    name: "Landing page, by headings and landmarks (H and D)",
    expect: "One level 1, then levels in order; every landmark named, none doubled.",
    run: async (page) => {
      await read(page, "/");
      await press("H", 16);
      await press("Top");
      await press("D", 8);
    },
  },
  {
    name: "Landing page: the contrast slider and its buttons",
    expect: "The slider named, its value as a ratio and what it reaches; a button's result read without focus moving.",
    run: async (page) => {
      await page.locator("#demo-ink").focus();
      await sleep(2000);
      await page.keyboard.press("ArrowRight");
      await sleep(1800);
      await page.getByRole("button", { name: "Smallest change for AAA" }).focus();
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(2000);
    },
  },
  {
    name: "Overlays page: turn the pretend overlay on and off",
    expect: "The button and its state; what changed, read without focus moving.",
    run: async (page) => {
      await page.goto(`${BASE}/accessibility-overlays/`);
      await sleep(5000);
      await page.getByRole("main").getByRole("button").first().focus();
      await sleep(1800);
      for (let i = 0; i < 2; i += 1) {
        await page.keyboard.press("Enter");
        await sleep(2000);
      }
    },
  },
  {
    name: "Example report's overview, by headings, then read line by line from the counts",
    expect: "Headings in order; each count with its name; the squares not read; the grid a table with headers.",
    run: async (page) => {
      await read(page, "/example/audit/");
      await press("H", 14);
      await press("Top");
      await press("H", 2);
      await press("Down", 16, 800);
      // T lands on the table's caption; the next line down is in it.
      await press("T");
      await press("Down", 2);
      await press("CellDown", 1);
      await press("CellRight", 2);
    },
  },
  {
    name: "Findings: open and close one, then the filters",
    expect: "Each finding a button in a heading, with its ratio, level and state; More filters: collapsed, expanded.",
    run: async (page) => {
      await page.goto(`${BASE}/example/audit/?tab=failed`);
      await sleep(5000);
      await page.locator("#panel-failed .accordion-button").nth(1).focus();
      await sleep(2200);
      await page.keyboard.press("Enter");
      await sleep(1500);
      await page.keyboard.press("Tab");
      await sleep(1800);
      await page.getByRole("button", { name: "More filters" }).focus();
      await sleep(1500);
      await page.keyboard.press("Enter");
      await sleep(1500);
      await page.keyboard.press("Tab");
      await sleep(1500);
      await page.keyboard.press("Tab");
      await sleep(1500);
    },
  },
  {
    name: "Coverage: a status filter, then a principle",
    expect: "The filter's group and button, pressed; the count of criteria; the principle collapsed or expanded.",
    run: async (page) => {
      await page.goto(`${BASE}/example/audit/?tab=coverage`);
      await sleep(5000);
      await page
        .locator("#coverage")
        .getByRole("button", { name: /^Partly checked/ })
        .focus();
      await sleep(1800);
      await page.keyboard.press("Enter");
      await sleep(2000);
      await page.locator("#coverage .accordion-button").nth(1).focus();
      await sleep(1800);
      await page.keyboard.press("Enter");
      await sleep(1500);
    },
  },
  {
    name: "Keyboard tab: only the stops with something found",
    expect: "The group, the button, pressed.",
    run: async (page) => {
      await page.goto(`${BASE}/example/keyboard/?tab=keyboard`);
      await sleep(5000);
      await page.getByRole("button", { name: /with something found$/ }).focus();
      await sleep(1800);
      await page.keyboard.press("Enter");
      await sleep(1800);
    },
  },
  {
    name: "Page structure tab, read by headings",
    expect: "The tab's heading, then the outline and landmarks under theirs.",
    run: async (page) => {
      await read(page, "/example/structure/?tab=structure");
      await press("H", 5);
      await press("Down", 12, 800);
    },
  },
  {
    name: "A failed scan's steps, read on from the heading",
    expect: "Each step with its state in words, why it stopped, then what to do.",
    run: async (page) => {
      await read(page, `/r/?id=${FAILED_SCAN}`, 8000);
      await press("H");
      await press("Down", 22, 900);
    },
  },
  {
    name: "Several pages: the progress, then the results' table",
    expect: "Each page with its state; then the heading, and each cell with its row and column headers.",
    run: async (page) => {
      await read(page, `/check/?id=${CHECK.running.id}`, 6000);
      await press("H");
      await press("Down", 8, 900);
      await read(page, `/check/?id=${CHECK.done.id}`, 8000);
      await press("H", 2);
      await press("T");
      await press("Down", 2);
      await press("CellDown", 2);
      await press("CellRight", 3);
    },
  },
  {
    name: "A missing page",
    expect: "The h1 in words; the big 404 not read.",
    run: async (page) => {
      await read(page, "/no-such-page/");
      await press("H", 2);
      await press("Down", 6, 800);
    },
  },
];

// NVDA's log, as (time, words) pairs: "IO - speech.speech.speak (HH:MM:SS.mmm) …" then
// "Speaking [ … ]". Only the quoted strings are words; the rest are speech commands.
function spoken(log) {
  const out = [];
  const lines = log.split(/\r?\n/);
  for (let i = 0; i < lines.length - 1; i += 1) {
    const head = lines[i].match(/^IO - speech\.speech\.speak \((\d\d:\d\d:\d\d\.\d{3})\)/);
    if (!head || !lines[i + 1].startsWith("Speaking [")) continue;
    const words = [...lines[i + 1].matchAll(/'((?:[^'\\]|\\.)*)'|"((?:[^"\\]|\\.)*)"/g)]
      .map((m) => (m[1] ?? m[2]).trim())
      .filter((w) => w && w !== "en");
    if (words.length) out.push({ at: head[1], words: words.join(" | ") });
  }
  return out;
}

/** Whether any NVDA is running: this one, or another (a person's, or another project's). */
function nvdaRunning() {
  const tasks = execFileSync("tasklist", ["/FI", "IMAGENAME eq nvda.exe", "/NH"], { encoding: "utf8" });
  return /^nvda\.exe/im.test(tasks);
}

// A second NVDA replaces the first, so starting one now would take NVDA from whoever runs it.
if (nvdaRunning()) {
  console.error("An NVDA is already running. Quit it (or wait for whoever is using it), then run this again.");
  process.exit(2);
}

const servers = [
  spawn(process.execPath, ["scripts/serve.mjs", "out-scan", "8001"], { stdio: "ignore" }),
  spawn(process.execPath, ["scripts/mock-api.mjs", "3199"], { stdio: "ignore" }),
];
// Started once the test's window is open and in front, so NVDA follows that one.
let nvda;
/** Whether the NVDA started here is still running: another one started meanwhile replaces it. */
const ownNvdaRunning = () => nvda !== undefined && nvda.exitCode === null && nvda.signalCode === null;
const results = [];
let browser;
let browserVersion = "unknown";
try {
  browser = await chromium.launch({
    headless: false,
    args: ["--force-renderer-accessibility", "--window-size=1320,920"],
  });
  browserVersion = browser.version();
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.goto(`${BASE}/privacy/`);
  foreground();
  nvda = spawn(NVDA, [`--log-file=${LOG}`, "--log-level=12"], { detached: true, stdio: "ignore" });
  nvda.unref();
  await sleep(9000);
  for (const step of STEPS) {
    foreground();
    await sleep(500);
    const from = clock();
    let error = null;
    try {
      await step.run(page);
    } catch (e) {
      error = String(e).split("\n")[0];
    }
    results.push({ name: step.name, expect: step.expect, from, to: clock(), error });
  }
} finally {
  await browser?.close();
  // Quits the running NVDA, so only while it is still the one started here: if another replaced
  // it, that one belongs to someone else.
  if (ownNvdaRunning()) {
    try {
      execFileSync(NVDA, ["-q"]);
    } catch {
      // Already gone.
    }
  }
  keyboard?.kill();
  for (const server of servers) server.kill();
}
await sleep(3000);
const log = existsSync(LOG) ? readFileSync(LOG, "utf8") : "";
rmSync(LOG, { force: true });
const said = spoken(log);
const nvdaVersion = log.match(/Starting NVDA version (\S+)/)?.[1];
if (nvdaVersion === undefined || said.length === 0) {
  console.error(
    "NVDA recorded nothing: it didn't start, or another NVDA replaced it during the run. No results were written.",
  );
  process.exit(1);
}
for (const r of results) r.heard = said.filter((s) => s.at >= r.from && s.at <= r.to).map((s) => s.words);
const run = { nvda: nvdaVersion, browser: `Playwright Chromium ${browserVersion} (headed)`, steps: results };
writeFileSync(OUT, JSON.stringify(run, null, 2));
console.log(`NVDA ${run.nvda}, ${run.browser}`);
for (const r of results) {
  console.log(`\n## ${r.name}${r.error ? `  [ERROR ${r.error}]` : ""}\nExpected: ${r.expect}`);
  for (const h of r.heard) console.log(`  - ${h}`);
}
console.log(`\nWritten: ${OUT}`);
