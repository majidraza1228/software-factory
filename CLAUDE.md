# Software Factory: project context

This file is loaded into every Claude Code session in this repo. Keep it short, factual, and current.

## What this is
A small task-tracking HTTP API (Fastify 5 + TypeScript + Zod), built and maintained through a
spec-driven "Software Factory" workflow. The app is deliberately small so the factory is easy to see.

## Commands
- `npm run dev`: start the API with reload on port 3000
- `npm run lint` / `npm run typecheck` / `npm test`
- `npm run verify`: lint + typecheck + tests with coverage gates. **Must pass before any PR.**

## Layout
- `src/app.ts`: `buildApp()` wires routes; tests use `app.inject()` (no network)
- `src/tasks/schema.ts`: Zod schemas and the `Task` type (single source of truth for shapes)
- `src/tasks/store.ts`: `TaskStore`, in-memory; inject a clock with `new TaskStore(() => date)`
- `src/tasks/routes.ts`: HTTP handlers; validate with `safeParse`, never trust `request.body`
- `test/`: Vitest; one `describe` per endpoint
- `specs/`: one spec per backlog ticket (`TASK-NNN-slug.md`), from `specs/_template.md`
- `.claude/agents/`: factory sub-agents; `.claude/hooks/`: deterministic gates

## Conventions
- ESM with `.js` import suffixes; strict TS (`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`)
- Errors are JSON: `{ error: "ValidationError", issues }` (400) or `{ error: "NotFound" }` (404)
- List endpoints return `{ data: [...] }`; add metadata beside `data`, never break its shape
- No new runtime dependencies without saying why in the spec
- No `console.log` in `src/` (lint fails); use `app.log`

## The factory workflow (how work gets done here)
1. **Spec**: every change starts from a spec in `specs/`. No spec, no code. Use `/new-spec`.
2. **Plan**: the `planner` agent reads the spec + code and appends an implementation plan to the spec.
3. **Tests first**: the `test-writer` agent turns acceptance criteria into failing tests.
4. **Implement**: the `implementer` agent makes the tests pass with the smallest change.
5. **Review**: the `reviewer` agent checks the diff against the spec and writes a verdict.
6. **Gate**: hooks run lint/typecheck on every edit and the full `verify` before Claude may stop.
   CI runs the same `verify`. A human reviews only a green PR.

Run the whole pipeline with `/ship-ticket specs/TASK-NNN-slug.md`.

## Guardrails (enforced by hooks, do not try to bypass)
- Never edit `.env*`, `package-lock.json` by hand, `.git/`, or `.claude/hooks/` during ticket work
- Never weaken a test, coverage threshold, lint rule, or tsconfig flag to make a check pass
- Never use `--no-verify`, `git push --force`, or `rm -rf`
