# Software Factory: Claude Code context

The project rules live in `AGENTS.md` so that every coding agent (Claude Code, GitHub Copilot, Codex)
follows the same ones. This file imports it; edit rules in `AGENTS.md`, not here.

@AGENTS.md

## Claude Code only
- The guardrails in `AGENTS.md` are enforced by hooks in `.claude/hooks/` (wired in
  `.claude/settings.json`); do not try to bypass them.
- Sub-agents (`planner`, `test-writer`, `builder`, `reviewer`) and slash commands (`/new-spec`,
  `/ship-ticket`, `/parallel-tickets`, `/review-pr`, `/new-factory`) live in `.claude/`.
- Nested `src/CLAUDE.md`, `test/CLAUDE.md` and `specs/CLAUDE.md` import the `AGENTS.md` beside them.
