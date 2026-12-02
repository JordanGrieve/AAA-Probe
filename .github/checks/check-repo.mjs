// The repository-wide checks: the ones no area's own tooling can see. Run by `./check.sh repo`
// and by .github/workflows/checks.yml on every pull request, whatever it changes.
//
//   node .github/checks/check-repo.mjs
//
// It lives in .github/checks/, not .github/scripts/, because web.yml runs (for about 20 minutes)
// on every change to .github/scripts/, which holds the site's self-audit.
//
// 1. ENGINEERING.md tells the truth, as far as a machine can read it: every code span that starts
//    with a top-level folder or file (`web/src/lib/report.ts`, `check.sh`) is a file or folder
//    git knows; every `npm run <script>` is a script in web/package.json; every
//    `./check.sh <area>` is an area in check.sh; every repo skill its skills map names is in
//    .claude/skills/. Class names, commands with arguments and paths relative to a subfolder are
//    not looked up: review reads those.
// 2. Every agent reads it: AGENTS.md opens with the instruction and imports it (@ENGINEERING.md),
//    CLAUDE.md imports AGENTS.md, and web/AGENTS.md points at it.
// 3. The pull request template's checklist is ENGINEERING.md's definition of done, line for line.
// 4. Workflows: every action pinned to a full commit SHA (or an image to a digest), top-level
//    `permissions` declared and nothing granted `write`, no `pull_request_target`, and each area
//    workflow's path filter still watches the folders listed in MUST_WATCH below (a folder missing
//    from a filter is a change that runs none of its checks).
//
// Node's standard library and git only, so it runs before `npm ci` and in a job with nothing
// installed. Prints every problem as `file: message` and exits 1 if there is any.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");

// What git knows: tracked files, and new ones not yet added that .gitignore doesn't exclude. Read
// from git rather than the disk so a path that exists only as an ignored local file (a build, a
// node_modules folder) fails here as it would in CI.
const KNOWN = new Set();
for (const file of execFileSync("git", ["ls-files", "-z", "--cached", "--others", "--exclude-standard"], {
  cwd: ROOT,
  encoding: "utf8",
  maxBuffer: 64 * 1024 * 1024,
})
  .split("\0")
  .filter(Boolean)) {
  const parts = file.split("/");
  for (let i = 1; i <= parts.length; i += 1) KNOWN.add(parts.slice(0, i).join("/"));
}
const problems = [];
const problem = (file, message) => problems.push(`${file}: ${message}`);
// Line endings normalised here, once: a Windows checkout gives every text file CRLF
// (.gitattributes `* text=auto`), and in a JavaScript regex `.` does not match `\r`, so a
// line-anchored pattern silently stops matching (the definition-of-done check failed that way).
const read = (file) => readFileSync(join(ROOT, file), "utf8").replace(/\r\n/g, "\n");

// ── 1. ENGINEERING.md tells the truth ────────────────────────────────────────────────────────
const ENGINEERING = "ENGINEERING.md";
const engineering = existsSync(join(ROOT, ENGINEERING)) ? read(ENGINEERING) : null;
if (engineering === null) {
  problem(ENGINEERING, "missing");
} else {
  // Paths are written from the repository root. A code span is taken as a path when its first
  // segment is one of these top-level entries; anything with a placeholder or a wildcard in it is
  // a pattern, not a path, and is not looked up.
  const TOP_LEVEL = new Set(readdirSync(ROOT).filter((name) => name !== ".git" && name !== "node_modules"));
  const spans = [...engineering.matchAll(/`([^`\n]+)`/g)].map((m) => m[1].trim());
  let pathsSeen = 0;
  for (const span of spans) {
    if (/\s/.test(span) || /[<>*{}$|]/.test(span) || /^[a-z]+:\/\//i.test(span)) continue;
    const path = span.replace(/:\d+(-\d+)?$/, "").replace(/\/$/, "");
    const first = path.split("/")[0];
    if (!TOP_LEVEL.has(first)) continue;
    pathsSeen += 1;
    if (!KNOWN.has(path)) problem(ENGINEERING, `names \`${span}\`, which git does not know (missing, or ignored)`);
  }
  // The canary: a pattern that matched nothing would pass every file.
  if (pathsSeen < 20) problem(ENGINEERING, `only ${pathsSeen} repo paths found in code spans; is the path check still reading it?`);

  const scripts = JSON.parse(read("web/package.json")).scripts ?? {};
  const npmRuns = [...engineering.matchAll(/npm run ([a-z][a-z0-9:-]*)/g)].map((m) => m[1]);
  if (npmRuns.length === 0) problem(ENGINEERING, "names no `npm run` script; is the script check still reading it?");
  for (const name of new Set(npmRuns)) {
    if (!(name in scripts)) problem(ENGINEERING, `names \`npm run ${name}\`, which is not a script in web/package.json`);
  }

  const areasLine = read("check.sh").match(/^AREAS=\(([^)]*)\)/m);
  if (!areasLine) {
    problem("check.sh", "no AREAS=(...) line to read the areas from");
  } else {
    const areas = new Set(areasLine[1].trim().split(/\s+/));
    const FLAGS = new Set(["--quick", "--changed", "--list", "--help"]);
    for (const m of engineering.matchAll(/\.\/check\.sh((?: [a-z-]+)*)/g)) {
      for (const word of m[1].trim().split(/\s+/).filter(Boolean)) {
        if (!areas.has(word) && !FLAGS.has(word)) problem(ENGINEERING, `names \`./check.sh ${word}\`, which is not an area or flag in check.sh`);
      }
    }
  }

  // The skills map: a table between <!-- skills:start --> and <!-- skills:end -->. A row whose
  // last cell says "repo" names skills that must be in .claude/skills/.
  const skills = between(engineering, "skills");
  if (skills === null) {
    problem(ENGINEERING, "no <!-- skills:start --> ... <!-- skills:end --> block");
  } else {
    let repoSkills = 0;
    for (const row of skills.split("\n").filter((line) => line.startsWith("|"))) {
      const cells = row.split("|").slice(1, -1).map((c) => c.trim());
      if (cells.length < 3 || !/^repo$/i.test(cells.at(-1))) continue;
      for (const m of cells[1].matchAll(/`([a-z0-9:-]+)`/g)) {
        repoSkills += 1;
        if (!existsSync(join(ROOT, ".claude/skills", m[1], "SKILL.md"))) {
          problem(ENGINEERING, `skills map names repo skill \`${m[1]}\`, but .claude/skills/${m[1]}/SKILL.md does not exist`);
        }
      }
    }
    if (repoSkills === 0) problem(ENGINEERING, "the skills map names no repo skill; is the table still read?");
  }
}

// ── 2. Every agent reads it ─────────────────────────────────────────────────────────────────
const INSTRUCTION =
  "Before any change, review, PR or merge, read ENGINEERING.md and follow it. If a request conflicts with it, say so before proceeding.";
if (!existsSync(join(ROOT, "AGENTS.md"))) {
  problem("AGENTS.md", "missing");
} else {
  const agents = read("AGENTS.md");
  const firstLines = agents.split("\n").filter((line) => line.trim()).slice(0, 3);
  if (!firstLines.some((line) => line.includes(INSTRUCTION))) problem("AGENTS.md", "does not open with the instruction to read ENGINEERING.md");
  if (!/^@ENGINEERING\.md\s*$/m.test(agents)) problem("AGENTS.md", "has no `@ENGINEERING.md` line, so Claude Code does not import it");
}
if (!existsSync(join(ROOT, "CLAUDE.md"))) problem("CLAUDE.md", "missing");
else if (!/^@AGENTS\.md\s*$/m.test(read("CLAUDE.md"))) problem("CLAUDE.md", "has no `@AGENTS.md` line");
if (!read("web/AGENTS.md").includes("ENGINEERING.md")) problem("web/AGENTS.md", "does not point at ENGINEERING.md");

// ── 3. The PR template's checklist is the definition of done ─────────────────────────────────
const TEMPLATE = ".github/pull_request_template.md";
if (engineering !== null) {
  const dod = checklist(between(engineering, "dod") ?? "");
  if (dod.length < 5) problem(ENGINEERING, "no definition of done between <!-- dod:start --> and <!-- dod:end -->");
  if (!existsSync(join(ROOT, TEMPLATE))) {
    problem(TEMPLATE, "missing");
  } else {
    const template = checklist(read(TEMPLATE));
    for (const item of dod) if (!template.includes(item)) problem(TEMPLATE, `is missing the definition-of-done item "${item}"`);
    for (const item of template) if (!dod.includes(item)) problem(TEMPLATE, `has "${item}", which is not in ENGINEERING.md's definition of done`);
  }
}

// ── 4. Workflows ─────────────────────────────────────────────────────────────────────────────
const WORKFLOWS = ".github/workflows";
const workflows = readdirSync(join(ROOT, WORKFLOWS)).filter((f) => /\.ya?ml$/.test(f));
if (workflows.length === 0) problem(WORKFLOWS, "no workflows found");
for (const file of workflows) {
  const path = `${WORKFLOWS}/${file}`;
  const text = read(path);
  // Comments don't count: a note about pull_request_target must not fail, and an action named only
  // in a comment is not run.
  const lines = text.split("\n").map((line) => line.replace(/(^|\s)#.*$/, ""));
  for (const [i, line] of lines.entries()) {
    const uses = line.match(/^\s*(?:-\s+)?uses:\s*["']?([^\s"']+)["']?/);
    if (!uses || uses[1].startsWith("./")) continue;
    const pinned = /@[0-9a-f]{40}$/.test(uses[1]) || /^docker:\/\/.+@sha256:[0-9a-f]{64}$/.test(uses[1]);
    if (!pinned) problem(`${path}:${i + 1}`, `\`${uses[1]}\` is not pinned to a full commit SHA (or an image digest)`);
  }
  const code = lines.join("\n");
  if (!/^permissions:/m.test(code)) problem(path, "declares no top-level `permissions:`");
  for (const [i, line] of lines.entries()) {
    if (/:\s*write(-all)?\s*$/.test(line) || /^\s*permissions:\s*write-all/.test(line)) {
      problem(`${path}:${i + 1}`, "grants write access; these workflows only read the repository");
    }
  }
  if (/\b(pull_request_target|workflow_run)\b/.test(code)) {
    problem(path, "uses pull_request_target or workflow_run, which run untrusted code with the repository's secrets");
  }
}

// What each area workflow must keep watching: folders its own tests read. Not every dependency:
// web.yml's self-audit also runs a jar built from service/, probes/ and content/, and leaving
// those out (so an engine PR doesn't spend 20 minutes on the site) is a decision recorded in
// ENGINEERING.md §1, not an oversight this list should hide. checks.yml must watch everything,
// so it has no filter at all.
const MUST_WATCH = {
  // web/fixtures/: FindingKeyTest, SummaryCommandTest and ReportSchemaTest read it.
  "ci.yml": ["service/**", "probes/**", "schema/**", "content/**", "web/fixtures/**"],
  "web.yml": ["web/**", "schema/**", ".github/scripts/**"],
  "deploy-checks.yml": ["deploy/**"],
};
for (const [file, needed] of Object.entries(MUST_WATCH)) {
  const path = `${WORKFLOWS}/${file}`;
  if (!existsSync(join(ROOT, path))) {
    problem(path, "missing");
    continue;
  }
  const filters = pathFilters(read(path));
  for (const event of ["push", "pull_request"]) {
    const watched = filters[event];
    if (!watched) {
      problem(path, `has no \`paths:\` filter under ${event}; expected one watching ${needed.join(", ")}`);
      continue;
    }
    for (const glob of needed) if (!watched.includes(glob)) problem(path, `${event} paths do not include "${glob}", so a change there runs none of its checks`);
  }
}
const checksPath = `${WORKFLOWS}/checks.yml`;
if (!existsSync(join(ROOT, checksPath))) problem(checksPath, "missing");
else if (/^\s+paths(-ignore)?:/m.test(read(checksPath))) problem(checksPath, "has a path filter; it must run on every pull request");

// ── Report ────────────────────────────────────────────────────────────────────────────────────
if (problems.length) {
  console.error(`check-repo: ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  ${p}`);
  process.exit(1);
}
console.log("check-repo: ENGINEERING.md, the agent files, the PR template and the workflows agree.");

// ── Helpers ───────────────────────────────────────────────────────────────────────────────────
function between(text, name) {
  const m = text.match(new RegExp(`<!-- ${name}:start -->([\\s\\S]*?)<!-- ${name}:end -->`));
  return m ? m[1] : null;
}

function checklist(text) {
  return text
    .split("\n")
    .map((line) => line.match(/^\s*- \[[ x]\] (.+)$/))
    .filter(Boolean)
    .map((m) => m[1].trim());
}

// The `paths:` list under `push:` and `pull_request:` in a workflow, read line by line (no YAML
// parser in the standard library). Only the form this repo uses: a block list (`- "glob"`)
// indented under `paths:`. Another form reads as "no filter" and fails loudly, which is the
// safe direction: rewrite it in the block form, or teach this function the new one.
function pathFilters(text) {
  const out = {};
  let event = null;
  let inPaths = false;
  let pathsIndent = 0;
  for (const line of text.split("\n")) {
    const indent = line.length - line.trimStart().length;
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const key = trimmed.match(/^([a-z_]+):/);
    if (indent === 2 && key) {
      event = key[1];
      inPaths = false;
      continue;
    }
    if (indent === 0) {
      event = null;
      inPaths = false;
      continue;
    }
    if (event && trimmed === "paths:") {
      inPaths = true;
      pathsIndent = indent;
      out[event] = [];
      continue;
    }
    if (inPaths) {
      const item = trimmed.match(/^-\s+["']?([^"']+)["']?$/);
      if (item && indent > pathsIndent) out[event].push(item[1]);
      else inPaths = false;
    }
  }
  return out;
}
