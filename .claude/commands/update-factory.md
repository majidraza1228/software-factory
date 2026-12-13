---
description: Pull the latest factory infrastructure into this project (hooks, agents, skills, scripts, commands). Never touches project-specific files.
argument-hint: (no arguments needed)
---

Sync this project's factory infrastructure with the latest from the software-factory source repo.

## What gets updated (factory-owned, not project-specific)

| Path | What it is |
|---|---|
| `.claude/hooks/*.mjs` | Guard, trace, verify-on-stop, check-edit, session-context, secrets, lib, slack hooks |
| `.claude/agents/*.md` | planner, builder, test-writer, reviewer |
| `.claude/skills/write-spec/SKILL.md` | Spec-writing skill |
| `.claude/skills/pr-review/SKILL.md` | PR review skill |
| `.claude/commands/*.md` | All slash commands (including this one) |
| `scripts/factory/` | worktree.mjs, trace-report.mjs, scan-secrets.mjs, parallel.sh |
| `.github/pull_request_template.md` | PR template |

## What is NEVER touched (project-specific)

`AGENTS.md`, `CLAUDE.md`, nested `AGENTS.md` files, `.claude/settings.json`,
`.githooks/pre-commit`, `.github/workflows/ci.yml`, `pyproject.toml`, `Makefile`,
`package.json`, `src/`, `tests/`, `specs/`.

## Steps

### Step 1: locate factory source
- If `~/factory/software-factory` exists, run `git -C ~/factory/software-factory pull --ff-only` to get the latest.
- Otherwise clone it: `git clone https://github.com/majidraza1228/software-factory ~/factory/software-factory`.
- Set `FACTORY=~/factory/software-factory`.

### Step 2: detect current project root
- Use `git rev-parse --show-toplevel` to find the project root. Call it `PROJECT`.
- Confirm `PROJECT` is not the factory itself (paths must differ).

### Step 3: diff and copy each factory-owned file
For each file in the table above that exists in FACTORY:
1. If the file does not yet exist in PROJECT — copy it, mark as **added**.
2. If the file exists in PROJECT and differs from FACTORY — copy it, mark as **updated**.
3. If identical — mark as **unchanged**, skip.

After copying `.claude/hooks/*.mjs`, re-apply the nvm Node absolute path fix to
`.claude/settings.json` **only if** the hooks section still uses a bare `node "` prefix
(not yet fixed). Run:
```
grep -q '"/Users/syedraza/.nvm' PROJECT/.claude/settings.json || \
  sed -i '' 's|"node \\\\"|"/Users/syedraza/.nvm/versions/node/v22.23.2/bin/node \\\\"|g' \
  PROJECT/.claude/settings.json
```

### Step 4: report
Print a table:

```
update-factory results
──────────────────────────────────────────────────────
File                                    Status
──────────────────────────────────────────────────────
.claude/hooks/guard.mjs                 updated
.claude/hooks/verify-on-stop.mjs        updated
.claude/agents/planner.md               unchanged
...
──────────────────────────────────────────────────────
N files updated, M added, K unchanged.
```

If anything was updated or added, send a Slack notification:
`node .claude/hooks/slack-notify.mjs "update-factory: N files updated in <PROJECT name>"`

### Step 5: commit (optional)
If any files changed, offer to commit with:
`factory: sync factory infrastructure from software-factory@<short-sha>`

Do not push — leave that to the user.
