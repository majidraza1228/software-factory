# Software Factory

A small task-tracking API (Fastify + TypeScript) that is built and maintained by a **Claude Code
Software Factory**: every change flows from a written spec through isolated sub-agents and
deterministic gates before a human ever reviews a PR.

![Agentic Software Factory](docs/images/agentic-software-factory.jpg)

```
 backlog idea ──/new-spec──▶ specs/TASK-NNN.md (ready)
                                   │  /ship-ticket
                                   ▼
   ┌──────────┐   ┌─────────────┐   ┌─────────────┐   ┌──────────┐
   │ planner  │──▶│ test-writer │──▶│ builder     │──▶│ reviewer │──▶ PR
   │plan+dsgn │   │ (red tests) │   │ (green)     │   │ (verdict)│
   └──────────┘   └─────────────┘   └─────────────┘   └──────────┘
        every edit ─▶ PreToolUse guard ─▶ PostToolUse lint+typecheck
        end of turn ─▶ Stop hook: npm run verify must pass
        PR ─────────▶ CI: same verify + "spec approved" check
```

## Beginner quick start: build a new project with the factory
> **Full guide for the CLI and the Claude desktop app, with troubleshooting:** [docs/GETTING-STARTED.md](docs/GETTING-STARTED.md)
> **How it works, in diagrams** (pipeline, sub-agents, safety gates): [docs/WORKFLOW.md](docs/WORKFLOW.md)
> **Approve from Slack and work remotely:** [docs/SLACK-APPROVALS.md](docs/SLACK-APPROVALS.md)

New to Claude Code? Follow these in order. Lines starting with `$` go in your **terminal**. Lines
starting with `/` go **inside Claude** (after you run `claude`), never in the terminal.

**1. Install the tools (once)**
```bash
$ node -v                                   # needs 20 or newer (conda users: run `conda deactivate` and `brew install node`)
$ npm install -g @anthropic-ai/claude-code  # Claude Code CLI
$ claude                                    # sign in, then type /exit
$ gh auth login                             # GitHub CLI (cli.github.com), so Claude can push and open PRs
```

**2. Get the factory and make `/new-factory` work everywhere (once)**
```bash
$ mkdir -p ~/factory && cd ~/factory
$ git clone https://github.com/majidraza1228/software-factory.git
$ cd software-factory && npm install
$ mkdir -p ~/.claude/commands && cp .claude/commands/new-factory.md ~/.claude/commands/
```

**3. Create an empty repo for your project** at https://github.com/new (no README, license or .gitignore).

**4. Let the factory set it up**
```bash
$ cd ~/factory/software-factory && claude
/new-factory https://github.com/<you>/<your-repo>  What it should build, in one sentence
```
Pass the URL **and** a description together — it asks nothing else. It infers the branch and stack
itself, clones your repo to `~/projects/<your-repo>`, adds the factory, checks the safety hooks,
and pushes. Type `/exit` when done.

**5. Describe your first feature**
```bash
$ cd ~/projects/<your-repo> && npm install && claude
/new-spec "what the feature should do, in one sentence"
```
Open the new file in `specs/` and check the acceptance criteria say what you want. Type `/exit`.

**6. Let the factory build it**
```bash
$ ls specs/                                  # find the file name, e.g. TASK-001-login-page.md
$ npm run factory:wt -- new TASK-001
$ cd ~/projects/<your-repo>-worktrees/task-001
$ claude "/ship-ticket specs/TASK-001-login-page.md"
```
Claude plans it, writes failing tests, writes the code until every check passes, has a separate
reviewer approve it, and opens a pull request.

**7. Review and merge**
```bash
$ npm run factory:trace                      # what the safety hooks saw and blocked
```
Open the pull request on GitHub, check CI is green, read the change, and merge. Repeat from step 5
for the next feature.

Using the Claude desktop app instead of the terminal? See [Path B in the guide](docs/GETTING-STARTED.md#path-b-claude-desktop-app-code-tab).
Stuck? "Unknown command" usually means you typed a `/` command in the terminal instead of inside
Claude, or started Claude in a different folder. Restart Claude after pulling new commands.

## What's in the factory

| Capability | Where | What it does |
| --- | --- | --- |
| Pipeline stage map | [`docs/sdlc-pipeline.md`](docs/sdlc-pipeline.md) | Plan, Design, Build, Test, PR as one workflow, with exit criteria per stage |
| Hierarchical memory | `AGENTS.md`, `src/AGENTS.md`, `test/AGENTS.md`, `specs/AGENTS.md` (each `CLAUDE.md` imports the one beside it) | Repo-wide conventions plus per-directory rules, shared by Claude Code, GitHub Copilot and Codex |
| Agent-readable specs | `specs/_template.md`, `specs/TASK-*.md` | Scope in/out, Given/When/Then ACs, Design, Plan, Review notes |
| Stage sub-agents | `.claude/agents/` | `planner`, `test-writer`, `builder`, `reviewer`, each with fresh context and scoped tools |
| Skills | `.claude/skills/` | `pr-review` (read-only), `write-spec`, `db-migration`, each with `allowed-tools` |
| Slash commands | `.claude/commands/` | `/new-factory`, `/new-spec`, `/ship-ticket`, `/parallel-tickets`, `/review-pr` |
| Parallel worktrees | `scripts/factory/worktree.mjs`, `parallel.sh` | One worktree + branch per ticket; several headless runs at once, `main` untouched |
| Claude Code hooks | `.claude/hooks/`, `.claude/settings.json` | Guard (protected files, secrets, dangerous shell), lint+tsc per edit, verify before stop, traces |
| Git hooks | `.githooks/pre-commit`, `commit-msg` | Secret scan + lint + types + tests on every commit; ticket-id commit subjects |
| CI | `.github/workflows/ci.yml` | Same verify + secret scan, and "src changed => approved spec" check |
| Traces | `.factory/traces/`, `.factory/runs/`, `npm run factory:trace` | What every agent did, what was blocked, full verify output |
| Rollout | [`PLAYBOOK.md`](PLAYBOOK.md) | Step-by-step to install this in another repo |
| Bootstrap | `/new-factory [repo URL]` | Asks which git repo to build in first, confirms access, then follows the PLAYBOOK there |

## Using GitHub Copilot or Codex in this repo
The rules live in `AGENTS.md` (root, plus `src/`, `test/` and `specs/`), which Codex, GitHub Copilot's
coding agent and most other agents read automatically. `CLAUDE.md` imports the same file, and
`.github/copilot-instructions.md` points Copilot Chat at it, so every agent gets one set of rules.
Those agents don't run Claude Code's slash commands or hooks: they follow the pipeline table in
`AGENTS.md` stage by stage, and the git hooks and CI still enforce the guardrails for everyone.

## Hooks

| Event | Hook | Blocks when |
| --- | --- | --- |
| `SessionStart` | `session-context.mjs` | never; injects branch, uncommitted count, worktrees, spec statuses |
| `PreToolUse` (Edit/Write/Bash) | `guard.mjs` | protected or quality-config edits; secrets in content or commands; `.skip`/`.only`; `--no-verify`, force push, push to main, `rm -rf`, `reset --hard`, reading `.env`, `printenv` |
| `PostToolUse` (Edit/Write) | `check-edit.mjs` | ESLint or `tsc` fails after a `.ts` edit (errors are fed back to Claude) |
| `PostToolUse` (*) / `SubagentStop` | `trace.mjs` | never; records every tool call and sub-agent completion |
| `Stop` | `verify-on-stop.mjs` | `npm run verify` fails while there are code changes; saves the log either way |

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
/parallel-tickets TASK-002 TASK-003
/review-pr
```

Headless (for CI or a cron "factory worker"):

```bash
npm run factory:parallel -- TASK-002 TASK-003   # one worktree + headless claude per ticket
npm run factory:trace                           # inspect what happened
```

## Put the factory in a new repo (Claude Code CLI, step by step)
Same flow as the [beginner quick start](#beginner-quick-start-build-a-new-project-with-the-factory), condensed.

```bash
# 1. One-time setup: Node 20+, git, Claude Code and the GitHub CLI
npm install -g @anthropic-ai/claude-code
claude            # sign in once, then /exit
gh auth login     # the factory pushes branches and opens PRs

# 2. Working folder + the factory
mkdir -p ~/factory && cd ~/factory
git clone https://github.com/majidraza1228/software-factory.git
cd software-factory && npm install

# 3. Create the target repo: an EMPTY repo at https://github.com/new (no README/license/.gitignore)

# (optional) make /new-factory available in every folder, not only inside this repo
mkdir -p ~/.claude/commands && cp .claude/commands/new-factory.md ~/.claude/commands/

# 4. Install the factory (pass URL + description — it asks nothing else)
#    Project is cloned to ~/projects/<your-repo>, never inside ~/factory/
claude
#   /new-factory https://github.com/<owner>/<your-repo>  One sentence describing what it builds
#   infers branch + stack itself; proves gates; commits to main (empty) or opens factory/bootstrap PR; then /exit

# 5. Work in the new repo (fresh session so its hooks and CLAUDE.md load)
cd ~/projects/<your-repo> && npm install
claude
#   /new-spec "<your first feature>"
#   read specs/TASK-001-*.md, fix the acceptance criteria, then /exit

# 6. One worktree + branch per ticket, then ship it
ls specs/TASK-001-*                                      # note the exact file name
npm run factory:wt -- new TASK-001
cd ~/projects/<your-repo>-worktrees/task-001
claude "/ship-ticket specs/TASK-001-<slug>.md"           # planner -> test-writer -> builder -> reviewer -> PR

# 7. Inspect, then review and merge the PR on GitHub (run inside the worktree)
npm run factory:trace
cat .factory/runs/latest-verify.log                      # must show exit: 0
```

Several tickets at once: `/parallel-tickets TASK-002 TASK-003`. Turn on "Automatically delete head
branches" in the repo settings so stacked PRs retarget to `main` after each merge. A worked example
built this way: [fde_tracking](https://github.com/majidraza1228/fde_tracking).

## API

| Method | Path | Notes |
| --- | --- | --- |
| GET | `/health` | `{ status: "ok" }` |
| GET | `/tasks` | `{ data: Task[] }` |
| POST | `/tasks` | `{ title, description? }` -> 201 |
| GET | `/tasks/:id` | 404 if missing |
| PATCH | `/tasks/:id` | `{ title?, description?, status? }` |
| DELETE | `/tasks/:id` | 204 |

Backlog: [`docs/backlog.md`](docs/backlog.md). New here? Start with the [walkthrough](docs/WALKTHROUGH.md): one ticket through every stage.

**Complete reference:** [`docs/REFERENCE-GUIDE.md`](docs/REFERENCE-GUIDE.md) — architecture, all stages, all guardrails, what can be improved, and the Dark Factory concept.

**CTO / leadership overview:** [`docs/CTO-OVERVIEW.md`](docs/CTO-OVERVIEW.md) — concept, origins, industry comparisons, reference repos, new project vs. existing project, roadmap.
