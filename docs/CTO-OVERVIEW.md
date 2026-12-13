# Software Factory — CTO Overview

> *"The assembly line didn't replace the engineer. It removed the parts of engineering that shouldn't require an engineer."*

---

## Table of contents

1. [What is a Software Factory?](#1-what-is-a-software-factory)
2. [The problem it solves](#2-the-problem-it-solves)
3. [Where the idea comes from](#3-where-the-idea-comes-from)
4. [How other teams are building this](#4-how-other-teams-are-building-this)
5. [Reference repositories to review](#5-reference-repositories-to-review)
6. [How this factory works — the core concepts](#6-how-this-factory-works--the-core-concepts)
7. [New project: start to finish](#7-new-project-start-to-finish)
8. [Existing project: adopting the factory](#8-existing-project-adopting-the-factory)
9. [What stays human](#9-what-stays-human)
10. [The roadmap: toward lights-out](#10-the-roadmap-toward-lights-out)
11. [Summary for decision-makers](#11-summary-for-decision-makers)

---

## 1. What is a Software Factory?

A **Software Factory** is a spec-driven, multi-agent development pipeline that takes a feature idea and delivers a reviewed, tested, documented pull request — with a human approving the requirements at the start and merging at the end, and AI handling every mechanical step in between.

The name comes from manufacturing. Henry Ford's insight was not "build cars faster" — it was **divide the work into discrete stations, let each station do only one job, and use inspection gates to stop defective work before it moves forward**. The Software Factory applies that same logic to code:

```
Idea → Spec (requirements, testable ACs)
     → Plan (design, implementation order)
     → Test (failing tests first)
     → Build (code that makes tests pass)
     → Review (independent, fresh-context check)
     → PR (ready to merge)
```

Each stage is handled by a **specialised AI agent** with a constrained set of tools. The planner cannot write code. The builder cannot modify tests. The reviewer has never seen the builder's reasoning — it sees only the diff and the spec, exactly like a real code reviewer. Quality gates at every stage mean bad work is caught immediately, not at the end.

---

## 2. The problem it solves

### For the developer

Today's AI-assisted development looks like this: a developer pastes context into a chat, the AI writes code, the developer checks whether it looks right, the developer pastes more context, the cycle repeats. There is no memory between sessions, no enforcement of conventions, no guarantee that tests were run, and no independent check on the AI's own work.

The result: AI-assisted teams are faster at typing but not necessarily better at shipping. The AI optimises for "making the error go away" rather than "solving the problem correctly."

### For the team

The harder problem is at the team level. Code review is too late — by the time a PR arrives, the reviewer is reconstructing context the developer has in their head, and has 15 minutes to review what took 3 hours to write. Quality gates (lint, types, tests) are configured but rarely enforced: `--no-verify` bypasses git hooks, `it.skip()` silences a failing test, and coverage thresholds get quietly lowered.

### What the factory changes

```
Every mistake becomes a rule.
Every rule is enforced by a hook or a gate.
Every gate is deterministic — it passes or it doesn't.
No human is asked to enforce a rule that a machine can enforce.
```

The factory does not replace developers. It eliminates the friction that makes development slow: re-explaining conventions to a new AI session, catching type errors after a full feature is written, reviewing code without the design context, debugging a flaky test that only fails in CI.

---

## 3. Where the idea comes from

The Software Factory concept draws from several converging threads in the industry.

### 3.1 Specification-driven development (1970s–present)

The requirement that **no code may be written without a spec** goes back to Dijkstra, Hoare, and formal methods. What's new is enforcing it mechanically: the guard hook blocks an AI agent from writing code if no `ready` spec exists, and CI blocks the PR if no approved spec is attached.

This is the same principle behind **test-driven development** (TDD, popularised by Kent Beck in the late 1990s): write the test before the code, so the test has actually been red and therefore can prove something. The factory extends this — write the spec before the test, write the test before the code, run an independent review before the PR. Each stage's output is the next stage's input.

### 3.2 CI/CD as a quality pattern (2000s)

Continuous integration established that quality gates should be automatic, deterministic, and impossible to skip. The factory applies this pattern to the generation side, not just the validation side. It is essentially **CI/CD for code generation**: every AI-written change passes through a fixed pipeline with deterministic gates before it can be merged.

### 3.3 Agent-based development research (2023–2024)

The idea of using multiple specialised AI agents rather than one general-purpose AI was popularised by several papers and projects:

- **SWE-bench** (2023, Princeton/Chicago) — the first systematic benchmark for AI agents on real GitHub issues. Showed that agents fail not because they can't code, but because they lose context, don't run tests, and don't verify their own work.
- **AutoGen** (Microsoft Research, 2023) — multi-agent framework where agents with different roles collaborate, with a human in the loop at configurable checkpoints. Demonstrated that role separation improves reliability.
- **ChatDev** (Tsinghua University, 2023) — simulated a software company with CEO, CTO, programmer, and tester agents. Showed that each agent having a fixed role and constrained tools produces more coherent output than a single all-purpose agent.
- **SWE-agent** (2024, Princeton) — an agent that can interact with a full shell and code editor, achieving state-of-the-art on SWE-bench by explicitly reasoning about the diff before committing.

### 3.4 Commercial platform team patterns (2022–present)

Large engineering organisations (Stripe, Airbnb, Shopify, Uber) have long maintained **internal developer platforms** — golden paths that codify how a new service gets created, what CI pipeline it uses, what observability is wired in by default, and what security policies apply. The factory is the AI-era version of this idea: instead of a Backstage template, it is a live agent pipeline that actively enforces the platform's conventions as code is being written.

### 3.5 The "assembly line" metaphor directly

The specific framing of agents as assembly line workers — each doing one job, parts moving forward only, inspection gates stopping bad work — comes from Deming's quality management principles (1950s Japan, adopted by Toyota's TPS) applied to software. The key insight: **quality is not a final inspection; it is built in at every step.** Detecting a defect at the end is 10× more expensive than detecting it at the step that introduced it.

---

## 4. How other teams are building this

The factory pattern is now being implemented across the industry. Here is a map of who is doing what and how it differs from this factory.

### 4.1 Devin (Cognition AI) — fully autonomous, black box

**What it is:** A commercial AI software engineer that takes a task description and autonomously browses the web, edits code, runs tests, and opens a PR.

**How it differs:**
- Devin is a black box — you cannot inspect what it does at each step or add your own quality gates.
- It does not enforce spec-first. It will write code from an ambiguous task description.
- No role separation — one agent does everything, which means design mistakes in the planning phase propagate all the way to the PR.
- No hook system — you cannot add project-specific guards.

**What it shows:** Fully autonomous PR generation is possible. Devin's SWE-bench scores are strong on well-defined tasks. The limitation is the same as any AI system given unconstrained agency: it optimises for passing the stated test, not for correctness, security, or maintainability.

**Reference:** [https://www.cognition.ai/blog/introducing-devin](https://www.cognition.ai/blog/introducing-devin)

---

### 4.2 GitHub Copilot Workspace — spec-first, human-centered

**What it is:** GitHub's agent layer on top of Copilot. You describe a task; Copilot Workspace writes a plan (like a spec), then proposes a code change. The human reviews the plan before code is generated.

**How it matches this factory:**
- Explicitly spec-first: plan → code, not code → justify.
- Plan is shown to the human and editable before any code is written.
- Tests are considered at the plan stage.

**How it differs:**
- Single-agent (no planner/builder/reviewer separation).
- No hook enforcement — the AI can break conventions and there is no gate to stop it.
- No worktree isolation — cannot run multiple tasks in parallel.
- Closed system: you cannot add custom gates or Slack approvals.

**What it shows:** Microsoft/GitHub have validated the spec-first model as the right UX for AI-assisted development. The factory takes the same idea and makes it enforceable and extensible.

**Reference:** [https://githubnext.com/projects/copilot-workspace](https://githubnext.com/projects/copilot-workspace)

---

### 4.3 Cursor + Rules for AI — convention injection

**What it is:** An AI-first code editor that lets you define `.cursorrules` files — project-specific conventions injected into every AI context.

**How it matches this factory:**
- `.cursorrules` ≈ this factory's `CLAUDE.md` files.
- Both inject project conventions into AI context automatically.

**How it differs:**
- No pipeline — Cursor is a conversational editor, not a spec-to-PR pipeline.
- No enforcement hooks — the AI reads the rules but nothing stops it from breaking them.
- No agent separation — one AI session does all the work.

**What it shows:** Injecting project-specific rules into AI context is now a standard practice. The factory's `CLAUDE.md` hierarchy (root → src → test → specs) is the same idea, implemented for a pipeline rather than an interactive editor.

---

### 4.4 Sourcegraph Cody + OpenCtx — contextual code intelligence

**What it is:** Sourcegraph's AI code assistant that uses the full codebase as context, with OpenCtx for injecting external context (Jira tickets, documentation, test results).

**How it matches this factory:**
- Full codebase context (not just the open file).
- External context injection (like this factory's `session-context.mjs` hook that injects spec status and git state at session start).

**How it differs:**
- Interactive/conversational, not pipeline.
- No quality gates.
- No agent roles.

---

### 4.5 LangChain's LangGraph — the agent orchestration layer

**What it is:** A graph-based framework for building stateful multi-agent applications, where nodes are agents (or tools) and edges define the flow of control.

**How it matches this factory:**
- The factory's pipeline (planner → test-writer → builder → reviewer) is a LangGraph-style DAG.
- TASK-005's multi-step agent uses LangGraph directly for the Reasoner → GuardrailChecker → HumanGate → ToolCaller flow.

**How it differs:**
- LangGraph is a tool, not a methodology. It tells you how to wire agents together; it doesn't tell you what roles agents should play, what files they should be allowed to touch, or how to enforce quality gates.

**What it shows:** The factory's pipeline design aligns with how the leading agent frameworks model multi-agent systems. If you wanted to run this factory's pipeline on LangGraph, the mapping is direct.

**Reference:** [https://github.com/langchain-ai/langgraph](https://github.com/langchain-ai/langgraph)

---

### 4.6 Anthropic Claude Code's agent model — the execution layer

**What it is:** Claude Code's native support for sub-agents: the ability to spawn a Claude session with a specific system prompt, constrained tool list, and fresh context, then return a result to the orchestrating session.

**How it maps to this factory:**
- `/ship-ticket` is an orchestrator that spawns planner, test-writer, builder, and reviewer as sub-agents.
- Each sub-agent gets exactly the system prompt in `.claude/agents/<role>.md` and no memory of the other agents' turns.
- The hook system (PreToolUse, PostToolUse, Stop) is wired into every sub-agent automatically.

**What it enables:** The factory is built on top of this model. Changing an agent's behaviour means editing one markdown file. Swapping from Claude to GPT-4 for a specific stage means changing one parameter.

---

### 4.7 Internal platform teams at scale — the enterprise pattern

Large engineering organisations don't use off-the-shelf AI tools for their core pipelines. They build internal platforms:

| Company | Approach |
|---------|---------|
| **Stripe** | "Service template" — new services are created from a Backstage template that pre-wires observability, CI, rate limiting, and API versioning |
| **Airbnb** | SmartStack + Nerve — internal service mesh and discovery; every service must register at startup; convention enforced by infra, not by developers |
| **Shopify** | "Rails Upgrade Bot" — automated PRs to upgrade Rails versions across hundreds of repos; the bot opens the PR, CI validates it, human merges |
| **Google** (reported) | "Automated PR agents" for large-scale refactors — same code change applied across thousands of repos with CI validation before human review |

**Common pattern:** At scale, the choice is between "every team implements the platform's conventions correctly" and "the platform enforces its own conventions mechanically." The factory is the second approach, applied at the single-repo level and extendable to multi-repo.

---

## 5. Reference repositories to review

### 5.1 This factory (source of truth)

```
https://github.com/majidraza1228/software-factory
```

**What to look at:**
- `AGENTS.md` — the master rules file for all coding agents
- `PLAYBOOK.md` — step-by-step installation guide
- `.claude/agents/` — planner, test-writer, builder, reviewer system prompts
- `.claude/hooks/` — guard, check-edit, verify-on-stop, trace, session-context
- `.claude/commands/` — /new-spec, /ship-ticket, /new-factory, /update-factory
- `specs/TASK-001` through `TASK-005` — progression from simple filter to full autonomous agent
- `.github/workflows/ci.yml` — the "approved spec required" check
- `docs/REFERENCE-GUIDE.md` — full technical deep-dive

**Recommended reading order:**
1. `README.md` — 5 minutes to understand what this is
2. `docs/WALKTHROUGH.md` — a single ticket through every stage with side-by-side comparison
3. `AGENTS.md` — the rules
4. `specs/TASK-001-filter-and-paginate-tasks.md` — what a finished spec looks like
5. `.claude/agents/builder.md` — what the builder agent is told to do (and not to do)
6. `.claude/hooks/guard.mjs` — the most important quality gate

---

### 5.2 Enterprise search (a factory-installed project)

```
https://github.com/majidraza1228/enterpise-search
```

**What it proves:**
- `/new-factory` can install the factory into a Python/FastAPI project (not just TypeScript/Node)
- The same AGENTS.md hierarchy, hook system, and pipeline work across stacks
- Makefile replaces npm scripts; ruff + pyright replace ESLint + tsc; pytest replaces Vitest

**What to look at:**
- `AGENTS.md` — Python-specific rules (ruff, pyright, pytest, FastAPI conventions)
- `Makefile` — `make verify` as the single gate
- `.claude/hooks/guard.mjs` — adapted for Python protected files (`pyproject.toml`, `Makefile` as quality config)
- `.claude/hooks/verify-on-stop.mjs` — calls `make verify`, pins Python + nvm PATH
- `docs/project/architecture.md` — Mermaid diagram of the RAG pipeline
- `docs/project/developer-guide.md` — 5 concepts, quick start, debugging table

---

### 5.3 Research and academic references

| Project | What to study | URL |
|---------|---------------|-----|
| **SWE-bench** | Benchmark for evaluating agents on real GitHub issues; shows where agents fail | [github.com/princeton-nlp/SWE-bench](https://github.com/princeton-nlp/SWE-bench) |
| **SWE-agent** | Shell + editor interaction pattern; ACI (agent-computer interface) design | [github.com/princeton-nlp/SWE-agent](https://github.com/princeton-nlp/SWE-agent) |
| **AutoGen** | Multi-agent conversation framework; role-based agent design | [github.com/microsoft/autogen](https://github.com/microsoft/autogen) |
| **ChatDev** | Simulated software company with CEO/CTO/developer/tester agents | [github.com/OpenBMB/ChatDev](https://github.com/OpenBMB/ChatDev) |
| **LangGraph** | Graph-based agent orchestration; used in TASK-005 | [github.com/langchain-ai/langgraph](https://github.com/langchain-ai/langgraph) |
| **AgentBench** | Benchmark across 8 distinct agent environments | [github.com/THUDM/AgentBench](https://github.com/THUDM/AgentBench) |

---

## 6. How this factory works — the core concepts

### Concept 1: The spec is the contract

Before any agent writes code, a human (or the write-spec skill) must produce a spec file with:
- **Problem**: what user pain this solves
- **Scope In / Out**: explicit boundaries
- **Acceptance criteria**: each one is Given/When/Then and independently testable
- **Status**: must be `ready` before the pipeline starts

The guard hook blocks any AI from writing code if no `ready` spec exists. CI blocks a PR if no spec with an approved reviewer verdict is attached. The spec is not documentation written after the fact — it is the contract that every downstream agent works from.

### Concept 2: Role separation prevents shortcuts

The most important constraint is that each agent can only touch its own layer:

```
planner     →  spec Design + Implementation plan sections only
test-writer →  test/ directory only
builder     →  src/ directory only
reviewer    →  spec Review notes only
```

If the builder could modify tests, it would change the test to pass rather than fixing the code. If the planner could write code, it would skip the design and go straight to implementation. The constraints are enforced by the guard hook — not by convention, not by trust.

### Concept 3: Gates are built into the loop, not bolted on at the end

```
Human says "done"
   ↓
verify-on-stop.mjs runs npm run verify
   ↓ passes?
Claude can end its turn
   ↓ fails?
Claude is blocked and must continue
```

This runs at every stop — not just before the PR. The builder cannot finish a session with a type error. The test-writer cannot finish with tests that don't compile. Quality is checked continuously, not at merge time.

### Concept 4: Fresh context = independent judgment

Every agent starts with no memory of previous agents' turns. The reviewer does not know what reasoning the builder used. It sees only:
- The spec (what was required)
- The diff (what was done)
- The verify output (did it pass the gates)

This is the same independence as a real code review. If the builder made a design mistake and the reviewer was in the same context window, it would be biased toward approving the builder's reasoning. Fresh context removes that bias.

### Concept 5: The trace is the audit log

Every tool call, every block, every sub-agent verdict is written to `.factory/traces/<date>/<session>.jsonl`. After a session:

```bash
npm run factory:trace
```

Outputs a human-readable summary: which files were edited, which actions were blocked, when verify ran, what the reviewer decided. This is not just useful for debugging — it is the evidence that the pipeline ran correctly.

---

## 7. New project: start to finish

### Step 1: Install the factory (`/new-factory <repo-url>`)

The `/new-factory` command takes a GitHub repo URL and:
1. Detects or clones the repo
2. Detects the stack (TypeScript/Node or Python/FastAPI, etc.)
3. Copies the factory skeleton: AGENTS.md, CLAUDE.md, hooks, agents, commands, scripts, CI workflow, git hooks
4. Adapts the skeleton to the detected stack (swaps npm scripts for Makefile, Vitest for pytest, etc.)
5. Runs all the quality gates to prove they work
6. Opens a `factory/bootstrap` PR (for existing repos) or commits directly to main (for empty repos)
7. Proposes the first 2–3 tickets

Time: approximately 10–20 minutes for the install, depending on repo size.

What you get: a repo where every AI agent that works in it follows the same rules, the same pipeline, and the same quality gates — automatically, without anyone having to remember to set them up.

### Step 2: Write specs (`/new-spec "<idea>"`)

```bash
/new-spec "Add rate limiting to the ingest API — 100 requests per IP per minute"
```

The write-spec skill:
- Reads the codebase to use real endpoint and field names in the ACs
- Picks the next TASK-NNN
- Writes `specs/TASK-NNN-add-rate-limiting.md` with 5–8 testable ACs
- Scaffolds `docs/TASK-NNN/architecture.md` and `developer-guide.md`
- Posts the ACs to Slack for human approval

If Slack is configured: you approve from your phone. If not: Claude shows the ACs in the session and asks.

### Step 3: Ship the ticket (`/ship-ticket specs/TASK-NNN-*.md`)

This runs the full pipeline automatically:

```
creates worktree (isolated branch)
  → planner agent (design + implementation plan)
  → human asked if planner has open questions
  → test-writer agent (failing tests for every AC)
  → builder agent (smallest src/ change to make tests pass)
  → reviewer agent (independent check)
  → if CHANGES REQUESTED: builder fixes, reviewer checks again (max 2 loops)
  → verify log confirmed exit: 0
  → git commit + push
  → PR opened with spec link, verify result, trace summary
  → Slack notification: "TASK-NNN PR ready for review: <link>"
```

Your role: merge the PR when you are happy with it.

### Step 4: Parallel tickets (`/parallel-tickets TASK-002 TASK-003`)

Each ticket runs in its own git worktree (isolated branch + file system). Two tickets building simultaneously do not corrupt each other's work. After both PRs are merged, the worktrees are cleaned up.

---

## 8. Existing project: adopting the factory

### Option A: Full factory install on a fresh branch

For a project that already has code but no factory infrastructure:

```bash
/new-factory https://github.com/<owner>/<repo>
```

The command:
1. Detects the existing stack and test command
2. Copies factory files onto a `factory/bootstrap` branch
3. Adapts guard.mjs to the project's protected files
4. Proves the gates work (runs lint, typecheck, tests)
5. Opens a PR for the team to review before the factory goes live

Nothing in `src/`, `tests/`, or `Makefile`/`package.json` is touched. The factory is infrastructure only.

### Option B: Incremental adoption

Teams that cannot merge everything at once can adopt stage by stage:

| Stage | What you get |
|-------|-------------|
| Copy `AGENTS.md` only | Every AI agent follows project conventions; no enforcement yet |
| Add `.claude/hooks/guard.mjs` | AI agents are blocked from touching protected files and writing secrets |
| Add `verify-on-stop.mjs` | AI agents must pass lint + tests before finishing a session |
| Add `.github/workflows/ci.yml` with spec check | PRs without approved specs are blocked |
| Add `/new-spec` and `/ship-ticket` | Full spec-to-PR pipeline available |

### Option C: Syncing the factory after updates (`/update-factory`)

As the factory evolves (new hooks, improved agent prompts, new commands), installed projects can pull the updates:

```bash
/update-factory
```

This command:
1. Pulls the latest from `~/factory/software-factory`
2. Diffs every factory-owned file (hooks, agents, skills, commands, scripts)
3. Copies changed files
4. Never touches project-specific files (AGENTS.md, settings.json, Makefile, CI workflow, pre-commit hook, src/, tests/)
5. Reports what changed
6. Offers to commit with `factory: sync factory infrastructure from software-factory@<sha>`

This is the multi-repo propagation story: one factory update propagates to all installed projects with a single command.

---

## 9. What stays human

The factory is designed so that humans are in the loop at exactly the two moments where human judgment has the highest value and mistakes have the highest cost:

### Approval 1: The spec

Before any code is written, a human sees the acceptance criteria and can:
- Change what "done" means
- Add an edge case the AI missed
- Veto a scope expansion the AI included
- Catch a misunderstanding of the product requirements

This is the **cheapest moment to catch a mistake**. Changing a line in a spec takes 30 seconds. Changing a line in a spec after code has been built, tested, reviewed, and deployed costs 10× more in every dimension.

### Approval 2: The merge

Before code ships to production, a human reviews the PR. At this point they have:
- The spec (what was required)
- The reviewer's verdict (independent check)
- The verify log (proof that all gates passed)
- The trace summary (what the AI actually did)
- The diff (what changed)

This is a **high-context review** — not "does this code look right?" but "does this code satisfy the requirements, and was the process sound?"

### What the factory never automates

- **What to build**: product strategy, backlog prioritisation, the question of whether this feature is the right feature
- **The guardrails themselves**: hooks, CI rules, quality thresholds — only humans modify these
- **Judgment calls**: escalation paths, security trade-offs, what counts as "done enough"
- **The kill switch**: the ability to pause, roll back, or override the pipeline

---

## 10. The roadmap: toward lights-out

The current factory sits at roughly 85% automated:

```
Manual        Semi-automated     Mostly automated      Lights-out
(all human)   (AI drafts,        (human approves       (zero human
               human edits       spec + merges PR)      in loop)
               every step)                   ▲
                                      This factory today
```

### Next steps toward 90–95%

**Automated spec approval for low-risk changes**
Add `FACTORY_AUTO_APPROVE_SPECS=true` for bug fixes and documentation — the Slack checkpoint is skipped. Human approval is required only for new features or scope changes.

**GitHub auto-merge**
Enable auto-merge in GitHub branch protection: when both CI checks pass and the branch is up to date with main, the PR merges automatically. This requires confidence that CI is a complete enough gate.

**Continuous deployment**
Wire a CD stage after CI: build Docker image → push to Cloud Run → smoke test → traffic shift. The factory has the Dockerfile stub; the CD wiring is a known pattern.

**Eval-driven regression detection**
A cron job that runs the eval harness against production on a schedule. If `task_success_rate` drops below threshold, it files a spec for a fix. This closes the feedback loop: production observation → new spec → automated fix.

### The 100% case: dark factory

A fully lights-out factory would require:
- A machine-readable PRD that serves as the source of truth for spec approval
- An LLM spec validator that approves ACs against the PRD (instead of a human)
- Auto-merge (covered above)
- Full CD (covered above)

The question for a CTO is: **at what level of automation does the risk/value trade-off cross?** The factory is built so you can answer this empirically — add one stage of automation at a time, observe the failure modes, and decide whether the remaining human checkpoint is worth its cost.

---

## 11. Summary for decision-makers

### What you get immediately

| Before the factory | After the factory |
|--------------------|------------------|
| AI output quality depends on the developer's prompting skill | AI output quality is bounded by deterministic gates |
| Conventions re-explained to AI each session | Conventions injected automatically from CLAUDE.md |
| Tests optional; coverage gates optional | Tests run after every file edit; coverage thresholds enforced |
| Code review without design context | Every PR carries spec + design + verify proof |
| One AI session at a time per repo | Multiple tickets in parallel, isolated worktrees |
| Quality checked at merge | Quality checked at every step |

### What it costs

- **Setup time**: 20–30 minutes to install the factory in a new repo (mostly automated via `/new-factory`)
- **Per-ticket overhead**: the pipeline adds a planning stage and a review stage. For trivial changes (<50 lines), this may be more process than the change warrants. The factory is optimised for significant features and bug fixes, not one-line typo fixes.
- **Maintenance**: the factory's hooks and agent prompts improve over time. `/update-factory` propagates those improvements to installed repos with a single command.

### What it proves (to a hiring manager or due diligence reviewer)

A project built with this factory demonstrates:
- **Spec-driven development**: requirements before code, every time
- **Separation of duties**: planner ≠ builder ≠ reviewer — each with constrained tools
- **Deterministic quality gates**: not "we ran the tests"; "the hook blocked the agent from finishing until the tests passed"
- **Auditability**: every decision traceable from spec AC → test → line of code → reviewer comment → commit
- **How to constrain AI agents**: the difference between "AI helped" and "AI was given the right constraints to produce trustworthy output"

### The one-line summary

> The Software Factory is the CI/CD pipeline for code generation: spec-first, role-separated, hook-enforced, and independently reviewed — so the output of an AI agent is as trustworthy as the output of a careful human engineer.

---

## Appendix: Terminology

| Term | Definition |
|------|-----------|
| **Spec** | A TASK-NNN markdown file with problem, scope, and testable acceptance criteria. The contract for a single change. |
| **Pipeline** | The fixed sequence: Spec → Plan → Test → Build → Review → PR |
| **Guard hook** | PreToolUse hook that runs before every Edit/Write/Bash call; blocks 20+ categories of risky actions |
| **Agent** | A Claude session with a specific system prompt, constrained tool list, and fresh context |
| **Worktree** | A second checkout of the same repo at a different path and branch; enables parallel ticket runs |
| **Verify** | The single gate: `npm run verify` or `make verify` = secret scan + lint + typecheck + tests + coverage |
| **Dark factory** | A fully automated pipeline that runs from backlog to deployed PR with no human in the loop |
| **AGENTS.md** | The master rules file; imported by CLAUDE.md and readable by every AI coding agent |
| **update-factory** | Slash command that syncs factory-owned files from the source repo into installed projects |
| **stop_hook_active** | A flag in Claude's stop hook payload that prevents an infinite re-verification loop |
