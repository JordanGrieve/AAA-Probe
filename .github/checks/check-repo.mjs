// The repository-wide checks: the ones no area's own tooling can see. Run by `./check.sh repo`
// and by .github/workflows/checks.yml on every pull request and every push to staging, whatever
// it changes.
//
//   node .github/checks/check-repo.mjs
//
// It lives in .github/checks/, not .github/scripts/, because .github/scripts/ holds the site's
// self-audit: `./check.sh --changed` runs the site's builds, browser tests and audit for any
// change there.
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
//    `permissions` declared and nothing granted `write`, no `pull_request_target`, no key written
//    twice in one mapping (GitHub refuses the whole file), and the triggers and job names branch
//    protection relies on (REQUIRED below).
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
  for (const { line, key } of duplicateKeys(text)) {
    problem(
      `${path}:${line}`,
      `has \`${key}:\` twice in one mapping; GitHub refuses the whole file ("Invalid workflow file"), so none of its jobs start`,
    );
  }
}

// The branch model (ENGINEERING.md §3): feature branches merge into staging, staging merges into
// main in one big pull request. Branch protection requires checks by job name, and a required
// check that never starts never passes, so:
// - checks.yml runs on every pull request (no branch or path filter): its job is required on both;
//   and on every push to staging, the default branch, so a merge that breaks it is seen at once;
// - the area workflows run on every pull request into main (no path filter): theirs are required
//   on main;
// - every job name branch protection requires still exists (a renamed job would leave every merge
//   waiting for a check nobody runs). Change this list and the protection rule together.
const REQUIRED = {
  "checks.yml": { branches: null, job: "Quick checks (./check.sh --quick)", push: "staging" },
  "ci.yml": { branches: "main", job: "Build and test" },
  "web.yml": { branches: "main", job: "Build, test and audit the viewer" },
  "deploy-checks.yml": { branches: "main", job: "Cost stop tests and deploy scripts" },
};
for (const [file, want] of Object.entries(REQUIRED)) {
  const path = `${WORKFLOWS}/${file}`;
  if (!existsSync(join(ROOT, path))) {
    problem(path, "missing");
    continue;
  }
  const text = read(path);
  const trigger = block(text, "pull_request");
  if (trigger === null) {
    problem(path, "does not run on pull_request");
    continue;
  }
  if (/^\s*paths(-ignore)?:/m.test(trigger)) {
    problem(path, "filters pull_request by path; a required check must run on every pull request it guards");
  }
  const branches = trigger.match(/^\s*branches:\s*\[([^\]]*)\]/m);
  if (want.branches === null && branches) {
    problem(path, "filters pull_request by branch; it must run on pull requests into staging and main");
  }
  if (want.branches !== null && !(branches && branches[1].split(",").map((b) => b.trim()).includes(want.branches))) {
    problem(path, `must run on pull requests into ${want.branches} (\`branches: [${want.branches}]\` under pull_request)`);
  }
  if (want.push) {
    const push = block(text, "push");
    const pushBranches = push?.match(/^\s*branches:\s*\[([^\]]*)\]/m);
    if (!(pushBranches && pushBranches[1].split(",").map((b) => b.trim()).includes(want.push))) {
      problem(path, `must run on pushes to ${want.push} (\`push:\` with \`branches: [${want.push}]\`)`);
    }
    if (push !== null && /^\s*paths(-ignore)?:/m.test(push)) {
      problem(path, `filters push by path; it must run after every merge into ${want.push}`);
    }
    // A concurrency group holds one pending run, so a group every push shares lets a third quick
    // merge replace the second's waiting run, and the second is never checked. Each push needs a
    // group of its own: its commit (CodeRabbit on #84).
    const group = text.match(/^concurrency:\s*\n\s+group:\s*(.+)$/m);
    if (group && !group[1].includes("github.sha")) {
      problem(path, `its concurrency group must include github.sha for pushes, or a merge into ${want.push} can go unchecked`);
    }
  }
  // The required job: named plainly, or (a job that also runs into staging) with a name of its
  // own there. GitHub counts a skipped job as a passed check, and checks belong to the commit, so
  // a run skipped into staging must never carry main's required name. Such a job's condition is
  // exactly STAGING_IF: it can skip only into staging, and stays cancellable. Compared as whole
  // strings, not by what they contain: a condition can contain the right words and still skip.
  const plainName = `name: ${want.job}`;
  const stagingName = `name: \${{ github.base_ref == 'staging' && '${want.job} (staging)' || '${want.job}' }}`;
  const STAGING_IF = "if: ${{ !cancelled() && (github.base_ref != 'staging' || needs.scope.outputs.run == 'true') }}";
  const job = jobBlock(text, (line) => line.trim() === plainName || line.trim() === stagingName);
  if (job === null) {
    problem(path, `has no job named "${want.job}", which branch protection requires`);
  } else {
    const conditions = job.filter((line) => /^ {4}if:/.test(line)).map((line) => line.trim());
    const staged = job.some((line) => line.trim() === stagingName);
    if (!staged && conditions.length > 0) {
      problem(path, `"${want.job}" has \`${conditions.join(" ")}\`; a required job may not skip into main`);
    }
    if (staged && !(conditions.length === 1 && conditions[0] === STAGING_IF)) {
      problem(
        path,
        `"${want.job}" runs into staging under its own name, so its condition must be exactly \`${STAGING_IF}\` (it has ${conditions.length ? `\`${conditions.join(" ")}\`` : "none"})`,
      );
    }
  }
}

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

// The lines of one trigger under `on:` (`  pull_request:` and what is indented under it), or null
// when the workflow has no such trigger. Read line by line: there is no YAML parser in the
// standard library, and the workflows here use the block form. A one-line `on: [push]` reads as
// "no pull_request trigger" and fails loudly, which is the safe direction. A comment line is
// skipped whatever its indent: YAML ignores it, and checks.yml's comment under `pull_request:` sat
// at two spaces, so it ended the block there and hid any filter written below it (CodeRabbit on
// #84). The next key, not a comment, is where a block ends.
function block(text, trigger) {
  const lines = text.split("\n");
  const start = lines.findIndex((line) => new RegExp(`^  ${trigger}:\\s*$`).test(line));
  if (start === -1) return null;
  const body = [];
  for (const line of lines.slice(start + 1)) {
    if (line.trim().startsWith("#")) continue;
    if (line.trim() && !line.startsWith("    ")) break;
    body.push(line);
  }
  return body.join("\n");
}

// Keys written twice in one mapping, as { line, key }. YAML forbids them, and GitHub refuses such a
// workflow outright, so a required check in it never starts and blocks main for good (ci.yml had
// `workflow_dispatch:` twice from 46fd8a8 to the fix). Read line by line, like block() above, for
// the block form these workflows use: a list item (`- `) starts a new mapping, and the text of a
// `|` or `>` value is skipped.
function duplicateKeys(text) {
  const found = [];
  // The mappings around the current line, outermost first: the column their keys start at, and
  // the keys seen so far.
  const open = [];
  // Inside a `|` or `>` value: the column of its key. Deeper lines are its text.
  let textUnder = -1;
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (/^\s*(#.*)?$/.test(line)) continue;
    const indent = line.search(/\S/);
    if (textUnder >= 0) {
      if (indent > textUnder) continue;
      textUnder = -1;
    }
    let column = indent;
    const item = line.match(/^\s*- +/);
    if (item) {
      column = item[0].length;
      while (open.length > 0 && open.at(-1).column >= column) open.pop();
      open.push({ column, keys: new Set() });
    }
    const rest = line.slice(column);
    const key = rest.match(/^([\w.-]+|"[^"]*"|'[^']*'):(\s|$)/);
    if (!key) continue;
    while (open.length > 0 && open.at(-1).column > column) open.pop();
    if (open.length === 0 || open.at(-1).column < column) open.push({ column, keys: new Set() });
    const keys = open.at(-1).keys;
    if (keys.has(key[1])) found.push({ line: i + 1, key: key[1] });
    keys.add(key[1]);
    if (/:\s*[|>][-+0-9]*\s*(#.*)?$/.test(rest)) textUnder = column;
  }
  return found;
}

// The lines of the job (under `jobs:`, its key at two spaces) that has a line `isNamed` accepts, from
// its key to the next job's key or the end of the file; null when no job has such a line. Read
// line by line like block() above: the job's own settings are at four spaces.
function jobBlock(text, isNamed) {
  const lines = text.split("\n");
  const at = lines.findIndex(isNamed);
  if (at === -1) return null;
  const isKey = (line) => /^ {2}[\w-]+:\s*$/.test(line);
  let start = at;
  while (start > 0 && !isKey(lines[start])) start -= 1;
  let end = at + 1;
  while (end < lines.length && !isKey(lines[end]) && !/^\S/.test(lines[end])) end += 1;
  return lines.slice(start, end);
}

function escapeRegExp(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
