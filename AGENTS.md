Before any change, review, PR or merge, read ENGINEERING.md and follow it. If a request conflicts with it, say so before proceeding.

@ENGINEERING.md

# Agents in this repository

- `ENGINEERING.md` is the single source of truth for how work is done here. It points to the
  brief (`HANDOFF.md`), the project skills in `.claude/skills/`, and each part's README.
- `web/AGENTS.md` adds Next.js's own note for work inside `web/` (this version of Next differs
  from your training data: read `web/node_modules/next/dist/docs/` before writing Next code).
- `./check.sh repo` fails if this file stops importing ENGINEERING.md or opening with the line
  above, so keep both when you edit it.
