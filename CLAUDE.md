# Software Factory: project context

Loaded into every Claude Code session in this repo. Nested `CLAUDE.md` files in `src/`, `test/` and
`specs/` add rules for those directories. Keep all of them short, factual and current.

## What this is
A small task-tracking HTTP API (Fastify 5 + TypeScript + Zod), built and maintained through a
spec-driven "Software Factory". The app is deliberately small so the factory is easy to see.

## Commands
- `npm run dev`: start the API with reload on port 3000
- `npm run verify`: secret scan + lint + typecheck + tests with coverage gates. **Must pass before any PR.**
- `npm run factory:wt -- new TASK-NNN`: isolated git worktree + branch for a ticket
- `npm run factory:trace`: summary of the last session's hook trace (blocks, edits, verify runs)

## Layout
- `src/`: app (`app.ts`, `tasks/schema.ts`, `tasks/store.ts`, `tasks/routes.ts`); see `src/CLAUDE.md`
- `test/`: Vitest through `app.inject()`; see `test/CLAUDE.md`
- `specs/`: one spec per ticket; see `specs/CLAUDE.md`
- `.claude/agents/`: stage sub-agents. `.claude/skills/`: reusable procedures. `.claude/hooks/`: gates
- `scripts/factory/`: worktrees, parallel runs, secret scan, trace report. `.githooks/`: git gates
- `.factory/` (git-ignored): traces and verify logs for human inspection

## Conventions
- ESM with `.js` import suffixes; strict TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)
- Errors are JSON: `{ error: "ValidationError", issues }` (400) or `{ error: "NotFound" }` (404)
- List endpoints return `{ data, meta }`; add metadata beside `data`, never break its shape
- No new runtime dependencies without saying why in the spec. No `console.log` in `src/`
- Commit subjects start with `TASK-NNN:` (or `factory:`, `chore:`, `docs:`, `fix:`)

## The pipeline: Plan -> Design -> Build -> Test -> PR
| Stage | Who | Output |
| --- | --- | --- |
| Spec | human or `/new-spec` (write-spec skill) | `specs/TASK-NNN-*.md`, status `ready` |
| Plan + Design | `planner` agent | Design + Implementation plan sections, status `planned` |
| Test (red) | `test-writer` agent | failing AC-named tests, status `in_progress` |
| Build (green) | `builder` agent | smallest `src/` change, `npm run verify` green, status `in_review` |
| Review | `reviewer` agent (or `/review-pr`) | verdict in Review notes |
| PR | `/ship-ticket` orchestrator | PR with verdict, trace summary, verify log |

No spec, no code. Run one ticket with `/ship-ticket specs/<file>.md`; run several with
`/parallel-tickets TASK-002 TASK-003` (one worktree each, never on `main`).
To install the factory in another repo, run `/new-factory`: it asks which git repo to build in first.

## Guardrails (enforced by hooks; do not try to bypass)
- Protected: `.env*`, lockfile, `.git/`, `.githooks/`, `.claude/hooks/`, `.claude/settings.json`,
  CI workflows, `scripts/factory/`, and quality configs (tsconfig, eslint, vitest)
- No secrets in code or commands; read them from env vars and document in `.env.example`
- Never skip tests, weaken thresholds, use `--no-verify`, force push, push to `main`, or `rm -rf`
