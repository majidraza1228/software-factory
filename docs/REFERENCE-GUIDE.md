# Software Factory — Complete Reference Guide

> *"The factory doesn't replace the SDLC. It automates it and makes it enforceable."*

---

## Table of contents

1. [What is the Software Factory?](#1-what-is-the-software-factory)
2. [The core problem it solves](#2-the-core-problem-it-solves)
3. [How the factory helps — concrete value](#3-how-the-factory-helps--concrete-value)
4. [Full architecture map](#4-full-architecture-map)
5. [The pipeline — stage by stage](#5-the-pipeline--stage-by-stage)
6. [The guardrails — how quality is enforced](#6-the-guardrails--how-quality-is-enforced)
7. [The agents — roles, tools, constraints](#7-the-agents--roles-tools-constraints)
8. [Commands and skills reference](#8-commands-and-skills-reference)
9. [Configuration reference](#9-configuration-reference)
10. [Slack approval workflow](#10-slack-approval-workflow)
11. [Parallel execution and worktrees](#11-parallel-execution-and-worktrees)
12. [Traces and observability](#12-traces-and-observability)
13. [What can be improved — honest gaps](#13-what-can-be-improved--honest-gaps)
14. [The Dark Factory — lights-out automation](#14-the-dark-factory--lights-out-automation)
15. [Quick reference card](#15-quick-reference-card)

---

## 1. What is the Software Factory?

A **Software Factory** is a spec-driven, agent-powered software development pipeline where every change flows through a fixed sequence of stages — Spec → Plan → Test → Build → Review → PR — each handled by a specialised AI agent with a fresh context, constrained tools, and deterministic exit criteria.

The name comes from manufacturing. A car factory has an assembly line: each station does one job, parts move only forward, and inspection gates physically stop a defective part from reaching the next station. The software factory applies the same principle to code:

| Manufacturing factory | Software Factory |
|-----------------------|-----------------|
| Assembly line stations | Pipeline stages (planner, test-writer, builder, reviewer) |
| Each station has one job | Each agent may only touch its own files |
| Inspection gates stop bad parts | Hooks block bad edits before they're committed |
| Quality is built in, not inspected at the end | Tests run on every edit, not just before merge |
| Blueprint before metal is cut | Spec with testable ACs before any code is written |
| Workers don't redesign the blueprint | Agents can't modify the spec's requirements |

### The Dark Factory concept (preview)

A **dark factory** (from manufacturing) is a fully automated factory that runs lights-out — no human workers on the floor, no lights needed. Applied to software: a pipeline that ships from idea to merged PR without any human in the loop. [Section 14](#14-the-dark-factory--lights-out-automation) covers what this would take and where the factory stands today.

---

## 2. The core problem it solves

### Problem 1: Ad-hoc AI prompting doesn't improve

When you chat with an AI one prompt at a time:
- Context gets re-pasted into every new session
- The AI judges its own work ("done!") with no external check
- Tests get edited to pass rather than the code fixed
- Nothing is written down — the same mistakes happen next time
- Two tasks in the same folder corrupt each other's work

### Problem 2: Traditional code review is too late

By the time a PR arrives, the developer has already made all the design decisions in their head. The reviewer gets a diff, not the reasoning. Bugs and architecture mistakes slip through because the reviewer doesn't have time to reconstruct the full context.

### Problem 3: Quality gates are optional

Lint, type checks, and test coverage are configured but only run if someone remembers to run them. `--no-verify` skips the git hook. `it.skip()` silences a failing test. An AI under pressure to "just make it work" will find these shortcuts.

### What the factory does instead

```
Every mistake becomes a rule.
Every rule is enforced by a hook or a check.
Every check is deterministic — it passes or it doesn't.
No human is asked to enforce a rule that a machine can enforce.
```

---

## 3. How the factory helps — concrete value

### For the developer

| Before | After |
|--------|-------|
| Write code, then write tests | Tests written first; code proven against them |
| Hold design in your head | Design written into the spec before any code |
| Re-explain conventions to AI each session | CLAUDE.md files load automatically |
| Fix CI failures 10 min after pushing | Hooks catch lint/type errors after every file edit |
| Review your own PR | Fresh reviewer agent with no memory of the build |
| Babysit every prompt | Watch the result; gates catch regressions |

### For the team

| Concern | How it's addressed |
|---------|-------------------|
| "Will the AI sneak in a secret?" | Guard hook blocks any edit containing a secret pattern; pre-commit scan; CI scan |
| "Will it lower the coverage threshold to pass?" | Quality-config files (`tsconfig.json`, `vitest.config.ts`, `eslint.config.js`) are protected |
| "What did it actually do?" | JSONL trace of every tool call, saved per session |
| "Can I trust this PR?" | Reviewer re-runs verify independently; PR carries spec + design + test proof + trace |
| "What if two agents work at the same time?" | Each ticket gets its own git worktree; `main` is never touched |

### For the hiring manager reading your portfolio

A factory-built project proves you understand:
- Spec-driven development (requirements before code)
- Separation of duties (planner ≠ builder ≠ reviewer)
- Deterministic quality gates (not "it looked fine to me")
- Auditability (every decision traceable to a spec)
- How to constrain AI agents (tools, file scope, fresh context)

---

## 4. Full architecture map

```
┌─────────────────────────────────────────────────────────────────────────────┐
│                           HUMAN LAYER                                        │
│  writes/approves spec · reviews PR · merges · maintains CLAUDE.md + hooks   │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                    /new-spec or /new-factory
                                │
┌───────────────────────────────▼─────────────────────────────────────────────┐
│                        SPEC LAYER  (specs/)                                  │
│                                                                              │
│  TASK-NNN-slug.md                                                            │
│  ├─ Problem           written by: human or write-spec skill                  │
│  ├─ Scope In / Out    "                                                      │
│  ├─ Acceptance criteria (Given/When/Then, numbered)                          │
│  ├─ API changes                                                              │
│  ├─ Non-functional                                                           │
│  ├─ Design            written by: planner agent                              │
│  ├─ Implementation plan  "                                                   │
│  └─ Review notes      written by: reviewer agent                            │
└───────────────────────────────┬─────────────────────────────────────────────┘
                                │
                        /ship-ticket
                                │
         ┌──────────────────────▼──────────────────────┐
         │          PIPELINE  (one git worktree)        │
         │                                              │
         │  planner ──▶ test-writer ──▶ builder         │
         │      │             │            │            │
         │   spec only    test/ only    src/ only       │
         │                                              │
         │               ──▶ reviewer ──▶ PR            │
         │                     │                        │
         │                spec only                     │
         └──────────────────────────────────────────────┘
                                │
         ┌──────────────────────▼──────────────────────────────────────┐
         │                    GATE LAYER                                │
         │                                                              │
         │  SessionStart    session-context.mjs   (inject live state)  │
         │  PreToolUse      guard.mjs              (block before act)   │
         │  PostToolUse     check-edit.mjs         (lint+tsc per edit)  │
         │  PostToolUse/*   trace.mjs              (record everything)  │
         │  Stop            verify-on-stop.mjs     (npm run verify)     │
         │  git pre-commit  .githooks/pre-commit   (secrets+lint+tests) │
         │  CI              .github/workflows/ci.yml                    │
         └──────────────────────────────────────────────────────────────┘
                                │
         ┌──────────────────────▼──────────────────────────────────────┐
         │                 MEMORY LAYER                                 │
         │                                                              │
         │  CLAUDE.md (root)   — project-wide rules                    │
         │  src/CLAUDE.md      — source file conventions               │
         │  test/CLAUDE.md     — test style, AC naming                 │
         │  specs/CLAUDE.md    — spec format, status flow              │
         └──────────────────────────────────────────────────────────────┘
                                │
         ┌──────────────────────▼──────────────────────────────────────┐
         │               OBSERVABILITY LAYER                            │
         │                                                              │
         │  .factory/traces/<day>/<session>.jsonl  — every tool call   │
         │  .factory/runs/red-tests.log            — test-writer proof │
         │  .factory/runs/latest-verify.log        — final gate output │
         │  npm run factory:trace                  — human summary      │
         └──────────────────────────────────────────────────────────────┘
```

---

## 5. The pipeline — stage by stage

### Stage 0: Spec (`/new-spec` → `write-spec` skill)

**Who:** human idea → `write-spec` skill (Claude) → human review

**What it does:**
- Reads existing specs for tone and naming conventions
- Reads the code the idea will touch (real field/endpoint names in ACs)
- Picks the next free TASK-NNN
- Creates `specs/TASK-NNN-slug.md` from the template
- Fills Problem, Scope In/Out, ACs (Given/When/Then), API changes, Non-functional
- Scaffolds `docs/TASK-NNN/architecture.md` and `docs/TASK-NNN/developer-guide.md`
- Adds the row to `specs/README.md` and `docs/backlog.md`
- Posts the ACs to Slack for human approval (if Slack hooks are installed)

**Exit criteria:** `status: ready`, every AC is testable, Scope Out is explicit

**Key rule:** *No code may be written until there is a `ready` spec.*

---

### Stage 1: Plan + Design (`planner` agent)

**Who:** `planner` agent (Opus model; tools: Read, Grep, Glob, Edit — spec file only)

**What it does:**
- Reads CLAUDE.md, the spec, and every source file the change will touch
- If any AC is ambiguous or untestable, **stops and reports the question** (does not invent requirements)
- Writes the **Design** section: data/type changes, exact API contract, validation rules, one rejected alternative with reasoning
- Writes the **Implementation plan**: files to touch, ordered steps, AC-to-test-name map, risks
- Sets `status: planned`

**Why a separate agent?** The planner never writes code. Its only output is a plan. This forces the design to be written down before implementation begins, so the builder can't skip design by going straight to code.

**Key output:** A flaky-test bug caught before a single line of code exists is typical. Example from TASK-002: *"The AC3 test can fail at random because `updatedAt` may not change within the same millisecond."*

---

### Stage 2: Test — Red (`test-writer` agent)

**Who:** `test-writer` agent (tools: Read, Grep, Glob, Edit, Write, Bash — `test/` only)

**What it does:**
- Reads the spec's Design and Implementation plan sections
- Creates one test per AC, named `AC1: <description>`, `AC2: <description>`, etc.
- Runs the tests and **confirms they fail** for the right reason
- Saves the red run to `.factory/runs/red-tests.log`
- Sets `status: in_progress`

**Why tests first?** A test written after the code has never actually caught a bug in that code. A test that has never been red proves nothing. The red run is proof that the test *can* fail — that it will actually catch regressions.

**Key constraint:** The test-writer may never touch `src/`. If a test seems wrong, it must stop and ask.

---

### Stage 3: Build — Green (`builder` agent)

**Who:** `builder` agent (tools: Read, Grep, Glob, Edit, Write, Bash — `src/` only)

**What it does:**
- Reads every test file to understand exactly what's expected
- Makes the smallest change to `src/` that makes all tests pass
- Cannot modify tests (the guard hook blocks it)
- Iterates until `npm run verify` passes
- Sets all AC checkboxes to `[x]` in the spec

**Why the builder can't touch tests:** This is the most important constraint. If the builder could edit tests, it would "fix" them to pass rather than fixing the code. The separation of duties forces honest work.

**What the hooks do while the builder works:**
- After every file edit → `check-edit.mjs` runs lint + tsc; feeds errors back immediately
- Before risky actions → `guard.mjs` blocks shortcuts (see [Section 6](#6-the-guardrails--how-quality-is-enforced))
- Before saying "done" → `verify-on-stop.mjs` runs `npm run verify`

---

### Stage 4: Review (`reviewer` agent)

**Who:** `reviewer` agent (fresh context; tools: Read, Grep, Glob, Bash, Edit — spec Review notes only)

**What it does:**
- Reads the full spec (requirements, design, plan)
- Runs `git diff main` to see what changed
- **Runs `npm run verify` itself** — does not trust earlier output
- For each AC: verifies the implementation satisfies it, cites the specific file and line number
- Checks scope: nothing outside "In" was added
- Checks no quality gates were weakened (thresholds, tsconfig flags, lint rules)
- Writes verdict into the spec's Review notes: **APPROVE** or **CHANGES REQUESTED**
- On CHANGES REQUESTED: orchestrator sends findings back to builder → review loop (max 2 iterations)

**Why a fresh context?** The reviewer has never seen the builder's reasoning. It sees only the code and the spec — exactly like a real independent code reviewer.

---

### Stage 5: PR (`/ship-ticket` orchestrator)

**Who:** `/ship-ticket` command (orchestrator — does not write code)

**What it does:**
- Confirms `.factory/runs/latest-verify.log` shows `exit: 0`
- Commits with subject `TASK-NNN: <spec title>` (pre-commit hook runs all checks again)
- Pushes the branch
- Opens a PR from `.github/pull_request_template.md` carrying:
  - Spec link
  - Reviewer verdict and nits
  - `npm run factory:trace` summary
  - Last lines of `latest-verify.log`
- Notifies Slack if `slack-notify.mjs` is installed

**What CI checks on the PR:**
1. `npm run verify` (same gate as local)
2. Secret scan
3. If `src/` changed → a `specs/TASK-*.md` must also have changed and must contain `**Verdict:** APPROVE`

---

## 6. The guardrails — how quality is enforced

The factory has **five independent layers** of quality enforcement. An AI agent would have to defeat all five to ship bad code.

### Layer 1: PreToolUse guard (`guard.mjs`)

Runs before every Edit, Write, MultiEdit, or Bash command. Blocks:

| What the AI tries | Block message |
|-------------------|---------------|
| Edit `.env*` | Protected secrets file |
| Edit `package-lock.json` | Protected lockfile |
| Edit `.claude/hooks/*` | Protected factory hooks |
| Edit `.claude/settings.json` | Protected factory settings |
| Edit `.github/workflows/*` | Protected CI workflow |
| Edit `tsconfig.json`, `eslint.config.js`, `vitest.config.ts` | Quality gate config — do not weaken |
| Write a secret (AWS key, `sk-ant-`, etc.) into any file | Secret detected |
| Add `it.skip()`, `it.only()`, `xit()` to a test | Tests must all run |
| `git commit --no-verify` or `git commit -n` | Skipping git hooks |
| `git push --force` | Force push |
| `git push origin main` | Direct push to main |
| `git reset --hard` | Hard reset |
| `rm -rf` | Recursive force delete |
| `cat .env`, `source .env`, read any `.env` file | Reading secrets file |
| `printenv`, `export -p`, `env` bare | Dumping environment variables |

### Layer 2: PostToolUse lint+tsc (`check-edit.mjs`)

Runs after every Edit, Write, or MultiEdit on a `.ts` file. Runs ESLint and `tsc --noEmit`. If either fails, the error is fed back to the AI **immediately** — before it can move on to the next file. The AI never accumulates a pile of type errors to fix at the end.

### Layer 3: Stop hook (`verify-on-stop.mjs`)

When Claude tries to end its turn (say "done"), this hook runs `npm run verify`:
```
secret scan + eslint + tsc + vitest + coverage gates (90/90/85/90)
```
If it fails, Claude is blocked from ending the turn and must continue. One limitation: to avoid an infinite loop, if Claude is already in a "continuing because of a block" state, the hook lets it stop without re-running. That's why this isn't the only layer.

### Layer 4: Git pre-commit hook (`.githooks/pre-commit`, `commit-msg`)

Runs on every `git commit`:
- Secret scan on staged files
- ESLint + tsc + vitest (full suite)
- Commit message must start with `TASK-NNN:`, `factory:`, `chore:`, `docs:`, or `fix:`

The AI cannot bypass this with `--no-verify` (the guard blocks it).

### Layer 5: CI (`.github/workflows/ci.yml`)

On every PR:
- `npm run verify` on a clean machine (no "works on my laptop")
- Secret scan
- If `src/**/*.ts` changed: a `specs/TASK-*.md` must have changed and must contain `**Verdict:** APPROVE` — **no approved spec, no merge**

---

## 7. The agents — roles, tools, constraints

| Agent | Model | May read | May write | May NOT |
|-------|-------|----------|-----------|---------|
| `planner` | Opus | everything | spec Design + Plan sections | touch src/, test/, commit |
| `test-writer` | Sonnet | spec + src/ | test/ only | touch src/, change ACs |
| `builder` | Sonnet | everything | src/ only | touch test/ or spec ACs |
| `reviewer` | Sonnet | everything | spec Review notes | change any code |

**Why each agent uses a fresh context:**
- No bias from prior turns ("I already decided X")
- The reviewer sees exactly what a human reviewer sees
- Mistakes in one stage don't contaminate the next
- Each agent can be replaced or upgraded independently

**Agent definitions** live in `.claude/agents/*.md`. Each file has a system prompt that is injected as the agent's starting context. Changing an agent's behaviour means editing that file.

---

## 8. Commands and skills reference

### Slash commands (`.claude/commands/`)

| Command | What it does | When to use |
|---------|--------------|-------------|
| `/new-spec "<idea>"` | Writes a spec with testable ACs and Slack checkpoint | Before any code is written |
| `/ship-ticket specs/TASK-NNN-*.md` | Runs the full pipeline: plan → test → build → review → PR | From inside a worktree |
| `/parallel-tickets TASK-002 TASK-003` | Spawns one worktree per ticket, runs `/ship-ticket` in each | Several independent tickets |
| `/review-pr` | Read-only review of the current branch; writes Review notes | Reviewing any branch |
| `/new-factory <repo-url>` | Installs the factory into a target git repo | Setting up a new project |

### Skills (`.claude/skills/`)

| Skill | Allowed tools | What it does |
|-------|--------------|--------------|
| `write-spec` | Read, Grep, Glob, Write, Edit | Turns a rough idea into a spec with testable ACs and docs scaffolding |
| `pr-review` | Read, Grep, Glob, Bash | Read-only review — no code changes |
| `db-migration` | Read, Grep, Glob, Edit, Bash | Generates a database migration with rollback |

Skills differ from commands in that they can be invoked directly with `/write-spec <args>` and have an `allowed-tools` constraint that limits what they can call.

### npm scripts

| Script | What it does |
|--------|--------------|
| `npm run dev` | Start API with live reload on port 3000 |
| `npm run verify` | Secret scan + lint + tsc + tests + coverage. The single gate. |
| `npm run factory:wt -- new TASK-NNN` | Create an isolated worktree + branch for a ticket |
| `npm run factory:wt -- remove TASK-NNN` | Remove the worktree after merging |
| `npm run factory:trace` | Print a summary of the last session's hook events |
| `npm run factory:parallel -- TASK-002 TASK-003` | Headless parallel ticket runs |

---

## 9. Configuration reference

### CLAUDE.md hierarchy

Claude Code loads CLAUDE.md files automatically based on the current working directory. The factory uses a cascade:

```
CLAUDE.md              ← loaded for every session in this repo
src/CLAUDE.md          ← additionally loaded when working in src/
test/CLAUDE.md         ← additionally loaded when working in test/
specs/CLAUDE.md        ← additionally loaded when working in specs/
```

Each file has a specific role:
- **Root `CLAUDE.md`**: project-wide conventions (error shapes, commit format, pipeline table, commands)
- **`src/CLAUDE.md`**: source file rules (no `console.log`, import discipline, error conventions)
- **`test/CLAUDE.md`**: test style (use `app.inject()`, name tests with AC ids, no `.skip`)
- **`specs/CLAUDE.md`**: spec rules (scope Out mandatory, AC format, status flow)

**Rule:** Edit the most specific CLAUDE.md. Root rules apply everywhere; nested rules only where needed.

### `.claude/settings.json`

Controls which tool calls are auto-approved (no prompt) and which are denied outright:

```json
{
  "permissions": {
    "allow": [
      "Bash(npm run verify)",
      "Bash(git push:*)",
      "Bash(gh pr create:*)"
    ],
    "deny": [
      "Read(./.env)",
      "Bash(git push --force:*)",
      "Bash(rm -rf:*)"
    ]
  },
  "hooks": { ... }
}
```

**Rule:** Only humans modify `settings.json`. It is in the guard's protected list.

### Spec front-matter status flow

```
draft → ready → planned → in_progress → in_review → done
```

| Status | Set by | Meaning |
|--------|--------|---------|
| `draft` | default | Incomplete; not ready for the pipeline |
| `ready` | human or write-spec | ACs are testable, scope Out is set |
| `planned` | planner | Design + Implementation plan written |
| `in_progress` | test-writer | Failing tests exist |
| `in_review` | builder | `npm run verify` passes, all ACs ticked |
| `done` | human after merge | PR merged |

---

## 10. Slack approval workflow

With Slack configured, the factory asks as little as possible in the terminal. Questions and checkpoints post to your Slack channel; you reply from your phone.

### What posts to Slack

| Moment | Message type | Expected reply |
|--------|-------------|---------------|
| `/new-spec` checkpoint — ACs ready | `:raising_hand:` | `approve` or `deny <reason>` |
| Planner has open questions | `:raising_hand:` | `approve` or `deny <what to change>` |
| PR ready | `:bell:` notification | no reply needed |
| Pipeline stopped on a blocker | `:bell:` notification | open the session |

### Fallback behaviour

- 9-minute timeout: falls back to asking in the session
- `NOT_CONFIGURED`: env vars missing, falls back to in-session
- Only replies from the configured `FACTORY_SLACK_APPROVER` member ID count

### Hook files

| File | Purpose |
|------|---------|
| `.claude/hooks/slack-ask.mjs` | Posts a question, polls for approve/deny reply, returns `APPROVED`, `DENIED: <reason>`, or `TIMEOUT` |
| `.claude/hooks/slack-notify.mjs` | Posts a one-line notification, no reply needed |

### Required env vars

```bash
export FACTORY_SLACK_BOT_TOKEN="xoxb-..."     # bot token from Slack app
export FACTORY_SLACK_CHANNEL="C0CQ4087RLL"    # channel ID (not name)
export FACTORY_SLACK_APPROVER="U0APPFJ0MGT"   # your Slack member ID
export FACTORY_SLACK_TIMEOUT_SEC=540          # optional, default 540s (9 min)
```

---

## 11. Parallel execution and worktrees

### Why worktrees?

A git worktree is a second (or third, fourth…) checkout of the same repository at a different path, on a different branch. Files are separate; git history is shared. This means:

- Two tickets can build simultaneously without touching each other's files
- `main` is never the working branch
- Each agent session gets a clean working state

### Workflow

```bash
# Create one worktree per ticket
npm run factory:wt -- new TASK-002
npm run factory:wt -- new TASK-003

# In separate terminals (or headless):
cd ../software-factory-worktrees/task-002 && claude "/ship-ticket specs/TASK-002-*.md"
cd ../software-factory-worktrees/task-003 && claude "/ship-ticket specs/TASK-003-*.md"

# Or use the parallel command (spawns both headlessly):
npm run factory:parallel -- TASK-002 TASK-003

# After merging:
npm run factory:wt -- remove TASK-002
npm run factory:wt -- remove TASK-003
```

### Conflict handling

If two tickets touch the same lines (as TASK-002 and TASK-003 did when both added fields to the same interface), the second PR will have a merge conflict. Resolve it in GitHub or locally — do not use `git reset --hard`. After resolving, CI re-runs `verify` on the merged result.

**Best practice:** Turn on "Automatically delete head branches" in GitHub repo settings. Enable branch protection on `main` requiring both CI checks and "up to date with main" before merge.

---

## 12. Traces and observability

### What gets recorded

Every tool call, every block, every sub-agent completion is written to `.factory/traces/<YYYY-MM-DD>/<session-id>.jsonl`. Each line is a JSON record:

```json
{ "event": "guard", "action": "block", "tool": "Edit", "path": "tsconfig.json", "ts": "..." }
{ "event": "guard", "action": "allow", "tool": "Edit", "path": "src/tasks/schema.ts", "ts": "..." }
{ "event": "check-edit", "action": "allow", "path": "src/tasks/schema.ts", "ts": "..." }
```

### Reading the trace

```bash
npm run factory:trace   # prints a human-readable summary of the last session
```

The summary shows:
- Which files were edited
- Which actions were blocked (and why)
- When verify ran and whether it passed
- Sub-agent completions with their verdicts

### Verify log

`.factory/runs/latest-verify.log` — the full output of the last `npm run verify` run. The `/ship-ticket` orchestrator checks this file for `exit: 0` before opening a PR.

`.factory/runs/red-tests.log` — the test-writer's red run, proving tests could fail.

---

## 13. What can be improved — honest gaps

### Current limitations

| Gap | Impact | Mitigation today |
|-----|--------|-----------------|
| In-process state store | Agent service data lost on restart | Acceptable for portfolio; real production needs SQLite or Postgres |
| `ScriptedReasoner` in TASK-005 | No real LLM calls in tests | Fine for testing; wiring real Claude is straightforward |
| MCP transport not fully wired | Tools called directly, not over MCP protocol | MCP wiring is a follow-up ticket |
| Dockerfile + Cloud Run config missing | Can't deploy TASK-005 | Add `Dockerfile` and `deploy.sh` as a next ticket |
| `pass^k` eval uses hardcoded samples | Not measuring live runs | Replace with real run storage from RunStore |
| No auth on the agent API | Internal only assumption | Add API key middleware before exposing publicly |
| Worktree conflicts require manual resolution | Minor friction on parallel tickets | Enforce non-overlapping file scopes in the spec |
| Stop hook allows second stop without re-verify | A determined agent can escape the gate | CI is the final backstop; this is an acceptable trade-off vs. infinite loops |

### What would make the factory stronger

1. **Richer spec templates per project type** — the current template is API-centric. A frontend, ML pipeline, or CLI tool needs a different template with different AC patterns.

2. **Automated spec improvement loop** — when a reviewer says CHANGES REQUESTED, the orchestrator should send the findings to a spec-updater that proposes revisions to the ACs, not just the code.

3. **Coverage of the agent layer itself** — `test/hooks.test.ts` tests the guard hook, but the agent prompts in `.claude/agents/*.md` are not tested. A "meta-factory" that tests agent behaviour would catch prompt regressions.

4. **Cost and latency tracking** — no token usage or timing data is captured per pipeline run. Adding this to the trace would let you optimise which stages use Opus vs. Sonnet.

5. **A spec-to-code traceability matrix** — right now you can trace AC → test name manually. Automated traceability (which lines of code satisfy which AC) would make the reviewer's job faster.

6. **Mutation testing** — `npm run verify` checks that tests pass. It doesn't check that tests actually catch bugs. Mutation testing (Stryker) would surface weak tests.

7. **Multi-repo support** — the factory is cloned once and installed via `/new-factory`. Changes to the factory (new hooks, improved agents) don't propagate automatically to installed repos. A `factory:update` command that pulls the latest skeleton would help.

---

## 14. The Dark Factory — lights-out automation

### What "dark factory" means

In manufacturing, a **lights-out factory** (dark factory) runs entirely without humans on the floor — robots do all the work, 24/7, in the dark. Applied to software:

> A dark software factory ships from a backlog item to a merged, deployed PR with zero human intervention.

### What the current factory does automatically

| Step | Automated today? |
|------|-----------------|
| Write spec from idea | Partial — Claude writes it, human must approve |
| Plan and design | Yes — planner agent |
| Write failing tests | Yes — test-writer agent |
| Write implementation | Yes — builder agent |
| Review | Yes — reviewer agent |
| Open PR | Yes — /ship-ticket |
| Merge PR | No — human must merge |
| Deploy | No — no deployment pipeline |
| Monitor for regressions | No — no production monitoring |

### What would lights-out require

**1. Autonomous spec approval**
Instead of a human approving ACs, an LLM spec-validator reviews the spec against the product requirements document (PRD). This requires a machine-readable PRD and a trust decision: are you comfortable with an AI deciding what the requirements are?

**2. Auto-merge with gating**
GitHub branch protection allows auto-merge when all required checks pass. The factory already makes CI deterministic. Auto-merge is one repo setting away — the missing piece is confidence that CI is a complete enough gate.

**3. Deployment pipeline**
A CD stage after CI: build the Docker image, push to Cloud Run, run a smoke test. If smoke test passes, traffic shifts. The factory has the Dockerfile stub; wiring Cloud Run CD is a known, well-documented pattern.

**4. Regression watchdog**
A cron job that runs the eval harness against production on a schedule. If `task_success_rate` drops, it files a spec for a fix. This closes the loop: production feedback → new spec → automated fix.

**5. The human's remaining role in a dark factory**

Even in a fully automated pipeline, humans own:
- **What to build** — the product strategy, the prioritised backlog
- **The guardrails** — hooks, CI rules, quality thresholds. These cannot be changed by agents.
- **The judgment calls** — escalation paths, policy decisions, what counts as "success"
- **The kill switch** — the ability to pause or roll back at any time

### Where this factory stands on the lights-out spectrum

```
Manual          Semi-automated         Mostly automated         Lights-out
 (all human)    (AI drafts, human        (human approves          (zero human
                 edits every step)        spec + merges PR)         in loop)
                                               ▲
                                        This factory
```

The factory sits at **"human approves spec + merges PR"** — roughly 85% automated. The remaining 15% (spec approval, merge, deploy) is deliberate: these are the moments where human judgment has the highest value and mistakes have the highest cost.

### How to move further toward lights-out (safely)

1. Add `FACTORY_AUTO_APPROVE_SPECS=true` to env — skips the Slack checkpoint for low-risk tickets (bug fixes, docs)
2. Enable GitHub auto-merge for branches where both CI checks pass
3. Wire Cloud Run CD — deploy on every merge to main
4. Add Arize monitoring — alert when success rate drops below threshold
5. Add a `cron-factory` job that picks the top `ready` spec and runs `/ship-ticket` on a schedule

Each step adds autonomy. Each step also adds a new failure mode. Move one step at a time, and add a monitoring hook before each step so you can observe the new failure mode before it causes harm.

---

## 15. Quick reference card

### Every day

```bash
# In the repo:
/new-spec "<feature or bug description>"    # write a spec
# Review and edit specs/TASK-NNN-*.md
npm run factory:wt -- new TASK-NNN          # create isolated worktree

# In the worktree:
/ship-ticket specs/TASK-NNN-*.md            # run the full pipeline

# After the PR is open:
npm run factory:trace                       # what the hooks saw
cat .factory/runs/latest-verify.log        # must show exit: 0
# Review PR on GitHub, check CI, merge
npm run factory:wt -- remove TASK-NNN      # clean up worktree
```

### Multiple tickets at once

```bash
/parallel-tickets TASK-002 TASK-003
# or headless:
npm run factory:parallel -- TASK-002 TASK-003
```

### Status at a glance

```bash
npm run factory:trace          # hook events, blocks, verify results
git worktree list              # all active worktrees
grep "^status:" specs/*.md     # all spec statuses
```

### The single gate

```bash
npm run verify
# = secret scan + eslint + tsc + vitest + coverage (90/90/85/90)
# Must pass before any PR can merge.
```

### Troubleshooting quick-hits

| Symptom | Fix |
|---------|-----|
| `node: Symbol not found: _sqlite3_changes64` | Open a new terminal (`.zshrc` fix is applied) or use `PATH="~/.nvm/versions/node/v22.23.2/bin:$PATH"` |
| `/ship-ticket` stops: "you are on main" | `npm run factory:wt -- new TASK-NNN`, then run from that worktree |
| Hook says "Blocked: ..." | Working as intended — fix the code, not the gate |
| `npm run verify` fails coverage | Write more tests; do not lower thresholds |
| Slack hook returns TIMEOUT | Nobody replied in 9 minutes — answer in the session |
| Reviewer says CHANGES REQUESTED | Builder gets findings automatically and tries again (max 2 loops) |
| Two tickets conflict | Merge one first, then rebase the second on main |

### File map

```
software-factory/
├── CLAUDE.md                       ← project-wide rules (loaded every session)
├── PLAYBOOK.md                     ← step-by-step to install in another repo
├── README.md                       ← quick start
├── docs/
│   ├── CTO-OVERVIEW.md             ← executive overview: concept, origins, industry map, reference repos
│   ├── REFERENCE-GUIDE.md          ← this file
│   ├── GETTING-STARTED.md          ← beginner setup (CLI + desktop app)
│   ├── WALKTHROUGH.md              ← one ticket through every stage with side-by-side comparison
│   ├── SLACK-APPROVALS.md          ← Slack setup and behaviour
│   ├── sdlc-pipeline.md            ← stage table with exit criteria
│   └── backlog.md                  ← ordered ticket queue
├── specs/
│   ├── CLAUDE.md                   ← spec rules (loaded when working in specs/)
│   ├── _template.md                ← copy this for every new ticket
│   ├── README.md                   ← spec index with status
│   └── TASK-NNN-*.md               ← one file per ticket
├── src/                            ← app source (Fastify + TypeScript)
│   └── CLAUDE.md                   ← source file rules
├── test/                           ← Vitest tests
│   └── CLAUDE.md                   ← test style rules
├── agent/                          ← TASK-005: Python/FastAPI autonomous agent
├── .claude/
│   ├── agents/                     ← planner, test-writer, builder, reviewer
│   ├── commands/                   ← /new-spec, /ship-ticket, /parallel-tickets, /review-pr, /new-factory
│   ├── hooks/                      ← guard, check-edit, trace, verify-on-stop, session-context, slack-ask, slack-notify
│   ├── skills/                     ← write-spec, pr-review, db-migration
│   └── settings.json               ← permissions allow/deny list + hook wiring
├── .githooks/
│   ├── pre-commit                  ← secrets + lint + tsc + tests on every commit
│   └── commit-msg                  ← enforce TASK-NNN: prefix
├── .github/
│   ├── workflows/ci.yml            ← verify + "approved spec" check on every PR
│   └── pull_request_template.md    ← PR template
├── scripts/factory/
│   ├── worktree.mjs                ← create/remove worktrees
│   ├── parallel.sh                 ← headless parallel runs
│   ├── scan-secrets.mjs            ← secret scanner
│   └── trace-report.mjs            ← human-readable trace summary
└── .factory/                       ← git-ignored; traces and verify logs
    ├── traces/                     ← JSONL per session
    └── runs/                       ← red-tests.log, latest-verify.log
```
