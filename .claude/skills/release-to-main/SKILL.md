---
name: release-to-main
description: How to release Probe by promoting `staging` into `main`. It covers bringing `main`'s last release merge back into `staging`, the full `./check.sh` on an up-to-date `staging`, the release PR and its body, waiting for Jordan's word to merge, and the live check afterwards. Use it whenever someone asks to release, ship, promote or deploy the website, to "merge staging into main", to open "the big PR", or asks why the staging → main PR says it is out of date. Not for feature PRs, which go into `staging` (ENGINEERING.md §3), and not for the hosted scanner, which is the `release-scanner` skill.
---

# Release: `staging` into `main`

Work lands on `staging` through small PRs that each run only the quick check. A release is one
PR from `staging` into `main`. It runs the full CI (about 25 minutes: every Java test, both web
builds, the browser tests, Probe's AAA scan of its own site and the deploy checks). Its merge
deploys the website, because Vercel's production branch is `main`. Jordan decides when it
merges. Never merge it, or enable auto-merge, without his explicit word in this conversation.

Run every command from the repository root in Git Bash, in a worktree of your own (ENGINEERING.md
§2): another session may be using the main checkout.

## 1. Bring `main`'s last merge into `staging` first

Each release merge leaves a merge commit on `main` that `staging` lacks. `main`'s protection
requires the PR branch to be up to date, so the next release PR shows "out of date" until that
commit is in `staging`. GitHub's "Update branch" button can't fix it, because it would push
straight to the protected `staging`.

```bash
git fetch origin
git rev-list --count origin/staging..origin/main   # 0: skip to step 2
git diff --stat origin/staging...origin/main        # three dots: what main has that staging lacks
```

The three-dot diff should be empty, because a release merge brings no change of its own. If it
isn't, `main` has a change that never went through `staging`, such as a hotfix. Stop and tell
Jordan before merging anything: the release would carry it or conflict with it.

If the count isn't 0, open a PR from `main` itself into `staging` (Jordan's choice, 3 December
2026). There's no branch or worktree to make or clean up. `main` is protected, so merging it
doesn't delete it.

```bash
gh pr create --base staging --head main --title "Sync main's release merge into staging" \
  --body "Brings main's release merge commit into staging, so the next release PR is up to date. No file changes."
```

Merge it with a merge commit once its quick check passes. It's a PR into `staging`, so you may.
Then run `git fetch origin`. Don't start step 2 until
`git rev-list --count origin/staging..origin/main` prints 0.

## 2. Run every check locally on up-to-date `staging`

The 25-minute CI should confirm a result you already have, not be the first run.

```bash
git worktree add --detach ../wt-release-check origin/staging
cd ../wt-release-check/web && npm ci && cd ..
./check.sh                      # every area: repo deploy web web-build service audit
```

You need JDK 25, Docker running, and the fixed ports free (ENGINEERING.md §1). Any failed area
blocks the release. Fix it with a PR into `staging`, never on the release branch. Then build and
look at the changed pages (the `verify-web-change` skill, step 3).

When the results are written down, remove the worktree from your own checkout, so the next
release can make it again at the same path. Nothing in it is kept: it is a detached copy of
`origin/staging`, and fixes go through PRs. `--force` deletes everything in it, so look first:

```bash
cd <your own checkout>
git -C ../wt-release-check status --short            # expect nothing, new files included
git -C ../wt-release-check status --short --ignored  # expect only the build output below
git worktree remove --force ../wt-release-check      # --force: node_modules and builds
```

The first `status` lists work: a changed file or a new one means a fix was started here by
mistake, so move it to a branch of its own. The second also lists ignored paths. After a full
`./check.sh` they are `service/target/` and, under `web/`, `.husky/_/`, `.next/`,
`next-env.d.ts`, `node_modules/`, `out/`, `out-scan/`, `playwright-report/`, `src/generated/`,
`test-results/` and `tsconfig.tsbuildinfo`. Anything else, such as a `.env`,
`.claude/settings.local.json` or `deploy/gcp/.last-image`, was put there by hand: copy it out
if it's needed before removing.

On Windows, `git worktree remove` can fail with "Filename too long" inside `node_modules`. Delete
the folder from PowerShell with `Remove-Item -LiteralPath "\\?\<full path>\wt-release-check"
-Recurse -Force`, then run `git worktree prune`.

## 3. Open the release PR

List the PRs in it:

```bash
git log --merges --first-parent --format='%s' origin/main..origin/staging
```

Write the body to a file first (outside the repository, e.g. your scratch folder), then create
the PR from it. Without `--body-file`, `gh` refuses to run outside an interactive terminal.

```bash
gh pr create --base main --head staging --title "Release: staging into main (#<first>–#<last>)" \
  --body-file <the body file>
```

Write the body from `.github/pull_request_template.md`, adding to it what PR #82 had:

- **What and why:** a table with one line per PR (number, what it does for the user), and
  "Do not merge until Jordan says so."
- **What merging deploys:** the website if `web/` changed. For `service/`, `probes/`,
  `content/`, the `Dockerfile` or `deploy/container/`, say plainly that nothing deploys: the
  scanner needs the `release-scanner` skill, starting with `deploy/local/prove.sh`. If the site
  states something the scanner must already do (`probe.retention` on the privacy page), deploy the
  worker before merging.
- **How it was tested:** step 2's `./check.sh` table with counts (Java tests, Playwright tests,
  the AAA scan), and each PR's own testing by reference.
- **Risks and what is not done:** gathered from every PR in it: what wasn't run, heard or
  measured (screen readers not used, `prove.sh` not run).
- **Definition of done:** ticked only where every PR in it meets the box. Name the exceptions.

Link the PR. Watch its checks; don't poll in a loop. CodeRabbit isn't required and is often
rate-limited, so review the whole release yourself (`pr-review-toolkit:review-pr`, or
`code-review` against `origin/main`) and say so in the PR.

## 4. Merge only on Jordan's word

When all four required checks are green and every conversation is resolved, tell Jordan it is
ready, with anything not verified, and wait. He merges, or tells you to. Use a merge commit
(the only method the repository allows). Never squash: a squashed release leaves `staging`
and `main` with different histories, and the next release conflicts.

## 5. After the merge

- Open https://www.wcagchecker.dev in a browser, not curl: Vercel's bot challenge answers
  scripts with a 429. Check that each user-facing change is live, and that the scan box still
  scans (it spends one of Jordan's three scans an hour).
- If the release carried engine changes, the scanner is still on the old image until the
  `release-scanner` skill runs. Ask Jordan whether to do that now.
- Do step 1 again straight away, so `staging` is ready for the next release.
- If the site is broken: promote the previous deployment in Vercel's dashboard (Deployments, the
  last good one, Promote), then fix forward with a PR into `staging`.
