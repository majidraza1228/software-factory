# Rollout playbook: put a Software Factory in another repo

Target: a team can run a real ticket through the factory by the end of day one.

## Day 0: prerequisites (30 min)
- **Follow [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md)** for machine setup (CLI or desktop app).
- **Pick the target repo first.** Decide which git repository the factory will build in (an existing
  repo, or a new empty one created at github.com/new) before copying anything. In Claude Code,
  `/new-factory` asks for this repo URL before it does anything else and confirms access to it.
- Claude Code installed for everyone; repo has a single command that runs lint + types + tests.
  If it doesn't, creating that command **is** step one; the factory is only as good as its gate.
- Agree on a ticket id format (here `TASK-NNN`) and a branch format (`feat/task-nnn-slug`).

## Day 1 morning: copy the skeleton (1-2 h)
Copy these from this repo and adapt names, commands and paths:

| Copy | Adapt |
| --- | --- |
| `AGENTS.md` (root) | commands, layout, conventions, the pipeline table (shared by Claude Code, Copilot and Codex) |
| `src/AGENTS.md`, `test/AGENTS.md`, `specs/AGENTS.md` | your layering, test style, spec rules; add one per major package |
| `CLAUDE.md` + nested `CLAUDE.md`, `.github/copilot-instructions.md` | nothing: they only point at the `AGENTS.md` beside them |
| `specs/_template.md`, `specs/README.md`, `docs/backlog.md` | nothing at first |
| `.claude/agents/*.md` | the verify command name, file globs each agent may touch |
| `.claude/skills/*` | keep `pr-review` + `write-spec`; replace `db-migration` with your top repeated task |
| `.claude/commands/*.md` | nothing at first |
| `.claude/hooks/*.mjs`, `.claude/settings.json` | protected paths, quality configs, `verify` command in `verify-on-stop.mjs` |
| `.githooks/*`, `scripts/factory/*` | the commands in `pre-commit`; worktree root if you prefer another location |
| `.github/workflows/ci.yml`, `.github/pull_request_template.md` | runtime setup steps |
| `test/hooks.test.ts` | protected paths, so the guardrails stay tested |

Then `npm install` (or your equivalent) so `prepare` points git at `.githooks/`.

## Day 1 midday: prove the gates (30 min)
Ask Claude to do each of these, and confirm each one is **blocked**:
1. Edit `.env` or the lockfile.
2. Add `it.only(` to a test, or lower a coverage threshold.
3. Write a fake AWS key into a source file. Run `cat .env`.
4. Introduce a type error, then try to finish the turn.
5. `git commit` a file with a lint error.
Then `npm run factory:trace` should list those blocks.

## Day 1 afternoon: ship one real ticket (2-3 h)
1. Pick a small, real backlog item. `/new-spec <idea>`; a human edits until the ACs are right.
2. `npm run factory:wt -- new TASK-NNN`, then in that worktree `/ship-ticket specs/TASK-NNN-*.md`.
3. Before reading code, the human reviewer inspects: the spec's Design and Review notes, the
   `factory:trace` summary, `.factory/runs/latest-verify.log`, and CI. Then the diff.
4. Merge. Write down every place you had to intervene; each one becomes a CLAUDE.md rule, a hook,
   or a skill.

## Week 1: scale out
- Run 2-3 tickets in parallel: `/parallel-tickets TASK-A TASK-B`. Prefer tickets that touch different
  files; when they overlap, merge in order and let the second branch merge `main`.
- Move one repeated task per week into `.claude/skills/` with the narrowest `allowed-tools`.
- Track: PRs merged without rework, guard blocks per PR (should fall), time from spec to green PR.

## Rules that keep it working
- No spec, no code. Scope "Out" is mandatory.
- Agents never grade their own work: the gate is a command, the review is a separate agent with fresh context.
- Humans own the guardrails: hooks, CI, quality configs and `scripts/factory/` are protected from agents.

## Lesson learned: protect main
In this repo, parallel tickets TASK-002 and TASK-003 both added a field in the same lines. A
conflict was resolved in the GitHub web editor, TASK-002's lines were dropped, and the PR merged
while CI was red. Turn on branch protection for `main` on day one: require the
"Secrets, lint, typecheck, test, coverage" and "Spec linked and reviewed" checks to pass and the
branch to be up to date before merging. Then the gates the agents obey bind humans too.
