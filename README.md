# Software Factory

A small task-tracking API (Fastify + TypeScript) that is built and maintained by a **Claude Code
Software Factory**: every change flows from a written spec through isolated sub-agents and
deterministic gates before a human ever reviews a PR.

```
 backlog idea ──/new-spec──▶ specs/TASK-NNN.md (ready)
                                   │  /ship-ticket
                                   ▼
   ┌──────────┐   ┌─────────────┐   ┌─────────────┐   ┌──────────┐
   │ planner  │──▶│ test-writer │──▶│ implementer │──▶│ reviewer │──▶ PR
   │ (plan)   │   │ (red tests) │   │ (green)     │   │ (verdict)│
   └──────────┘   └─────────────┘   └─────────────┘   └──────────┘
        every edit ─▶ PreToolUse guard ─▶ PostToolUse lint+typecheck
        end of turn ─▶ Stop hook: npm run verify must pass
        PR ─────────▶ CI: same verify + "spec approved" check
```

## The four pillars

| Pillar | Where | What it does |
| --- | --- | --- |
| Structured specs | `specs/_template.md`, `specs/TASK-*.md` | Problem, scope in/out, testable acceptance criteria, plan, review notes |
| Persistent project context | `CLAUDE.md`, `SessionStart` hook | Commands, layout, conventions, workflow; live branch + spec status on every session start |
| Isolated sub-agents | `.claude/agents/*.md` | `planner`, `test-writer`, `implementer`, `reviewer`, each with its own context window and least-privilege tools |
| Deterministic verification | `.claude/hooks/*.mjs`, `.github/workflows/ci.yml` | Block protected-file edits, skipped tests, and dangerous commands; lint+typecheck after each edit; full verify before Claude can stop; same checks in CI |

## Hooks (in `.claude/settings.json`)

| Event | Hook | Blocks when |
| --- | --- | --- |
| `SessionStart` | `session-context.mjs` | never; injects branch, uncommitted count, spec statuses |
| `PreToolUse` (Edit/Write/Bash) | `guard.mjs` | editing `.env*`, lockfile, hooks, settings, CI, or quality configs; adding `.skip`/`.only`; `--no-verify`, force push, `rm -rf`, `reset --hard` |
| `PostToolUse` (Edit/Write) | `check-edit.mjs` | ESLint or `tsc` fails after a `.ts` edit (errors are fed back to Claude) |
| `Stop` | `verify-on-stop.mjs` | `npm run verify` (lint, types, tests, coverage >= 90%) fails while there are code changes |

`test/hooks.test.ts` keeps the guardrails themselves under test.

## Run it

```bash
npm install
npm run verify        # lint + typecheck + tests + coverage
npm run dev           # http://localhost:3000/tasks
```

In Claude Code, from the repo root:

```
/new-spec Add task priorities with a priority sort
/ship-ticket specs/TASK-001-filter-and-paginate-tasks.md
```

Headless (for CI or a cron "factory worker"):

```bash
claude -p "/ship-ticket specs/TASK-002-....md" --permission-mode acceptEdits
```

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | `{ status: "ok" }` |
| GET | `/tasks` | `{ data: Task[] }` |
| POST | `/tasks` | `{ title, description? }` -> 201 |
| GET | `/tasks/:id` | 404 if missing |
| PATCH | `/tasks/:id` | `{ title?, description?, status? }` |
| DELETE | `/tasks/:id` | 204 |

Backlog: [`docs/backlog.md`](docs/backlog.md).
