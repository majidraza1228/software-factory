# Walkthrough: one ticket through the Software Factory

This guide follows one real ticket, **TASK-002: Task priorities**, from a one-line idea to a merged
pull request. At every step it shows two things side by side:

- **Traditional SDLC / ad-hoc AI**: how most teams do it today, either by hand or by chatting with an
  AI assistant one prompt at a time.
- **Software Factory**: what this repo does instead, the exact command you type, and what you see.

You don't need to know Fastify, Zod or Claude Code internals to follow along.

> **Where the outputs come from.** The ticket's own artifacts (spec, Design, plan, test names, red
> and green test runs, the diff, the review and the verify result) are copied from the real run
> that produced [PR #3](https://github.com/majidraza1228/software-factory/pull/3). In that run the
> stage agents were launched outside Claude Code's hook runner, so the hooks did not fire
> automatically. The same checks were run explicitly after each stage instead, and no JSONL hook
> trace exists for it. The "blocked" examples in sections 7 and 9 were produced separately, by
> feeding the same actions to this repo's real hooks. When you run `/ship-ticket` inside Claude
> Code, the hooks fire on their own and write the trace.

---

## 0. The big idea in one minute

A traditional SDLC (software development life cycle) has the same stages you'll see here:
requirements, design, build, test, review, release. **The factory doesn't replace the SDLC. It
automates it and makes it enforceable.**

| | Traditional SDLC | Ad-hoc AI prompting | Software Factory |
| --- | --- | --- | --- |
| Who does the work | People, by hand | One AI chat, guided prompt by prompt | Specialised AI agents, one per stage |
| How "done" is decided | A person says so | The AI says "done!" | A command must pass (`npm run verify`) |
| Where knowledge lives | People's heads, wikis | Re-pasted into every chat | `CLAUDE.md` files and specs in the repo |
| What stops bad code | Code review, if someone catches it | Nothing | Hooks block it **before** it's written or committed |
| What a reviewer gets | A diff | A diff | A diff + spec + plan + test proof + AI review + trace |

Think of a car factory. A traditional workshop has skilled people building each car by hand. An
ad-hoc AI is a very fast apprentice with no supervision. The factory is an assembly line: every
station has one job, and inspection gates that physically stop a bad part from moving on.

### The cast

| Role | File | What it may touch |
| --- | --- | --- |
| **You** (the developer) | - | Write or approve the spec, review the final PR, merge |
| **planner** agent | `.claude/agents/planner.md` | Reads code; writes only the spec's Design and Plan sections |
| **test-writer** agent | `.claude/agents/test-writer.md` | Writes only files in `test/` |
| **builder** agent | `.claude/agents/builder.md` | Writes only files in `src/`; can never change tests |
| **reviewer** agent | `.claude/agents/reviewer.md` | Reads everything; writes only the spec's Review notes |
| **Hooks** (the gates) | `.claude/hooks/`, `.githooks/` | Run automatically; can block any of the above |
| **CI** | `.github/workflows/ci.yml` | Re-runs every check on GitHub for every PR |

Each agent starts with a **fresh, empty memory** (an isolated context window). The reviewer has
never seen the builder's reasoning, so it judges only the code and the spec, like a real
independent reviewer.

---

## 1. The idea arrives

The backlog says: *"Task priorities (low/medium/high)."* That's all.

**Traditional / ad-hoc.** A developer reads the line, makes assumptions, and starts coding. With an
AI, they type *"add priorities to tasks"* into a chat. Nobody wrote down what the default is,
whether `"HIGH"` is valid, or whether sorting is included. Those decisions get made silently, in
code, and get discovered in review, or in production.

**Factory.** Nothing gets coded until there is a **spec**. You type, in Claude Code at the repo root:

```
/new-spec Task priorities (low/medium/high) settable on create and update
```

This runs the **write-spec** skill (`.claude/skills/write-spec/SKILL.md`). It may only touch
`specs/` and `docs/backlog.md`. It creates `specs/TASK-002-task-priorities.md` from the template.
Here is the heart of that spec, the part everything else is checked against:

```markdown
## Scope
- In: a `priority` field (`low` | `medium` | `high`) on tasks, settable on `POST /tasks` and
  `PATCH /tasks/:id`, returned everywhere a task is returned.
- Out: sorting or filtering the list by priority, priority-based notifications, numeric priorities.

## Acceptance criteria
- [ ] AC1: Given no `priority` in the body, when I `POST /tasks`, then the created task has `priority: "medium"`.
- [ ] AC2: Given `priority: "high"` in the body, when I `POST /tasks`, then the task is created with `priority: "high"`.
- [ ] AC3: When I `PATCH /tasks/:id` with `{ "priority": "low" }`, then the task's priority is `low`,
      `updatedAt` changes, and the other fields are unchanged.
- [ ] AC4: When I `POST` or `PATCH` with a priority that is not `low`, `medium` or `high` (e.g. `"urgent"`,
      `"HIGH"`, `1`, `null`), then I get 400 `{ error: "ValidationError", issues }`.
- [ ] AC5: `GET /tasks/:id` and `GET /tasks` include `priority` on every task.
```

Three things make this spec "agent-readable":

1. **Every acceptance criterion (AC) is testable.** "Works well" is not an AC. "Returns 400 for
   `"HIGH"`" is.
2. **Scope Out is written down.** Sorting by priority is explicitly *not* this ticket. That one line
   stops the AI from gold-plating.
3. **ACs are numbered.** Tests will be named `AC1: ...`, `AC2: ...`, so anyone can trace each
   requirement to its proof.

**You (the human) read the spec and fix anything wrong. This is the most valuable 5 minutes of the
whole process.** Everything downstream is only as good as these criteria.

---

## 2. Context: how the AI already knows the project

**Traditional / ad-hoc.** A new team member reads the wiki, or asks around. With AI chat, you paste
the same context into every new conversation: "we use Fastify, errors look like this, don't use
console.log...". You forget half of it, and the AI breaks a convention.

**Factory.** Context lives in the repo, and Claude Code loads it automatically:

| File | Loaded when | Example rule |
| --- | --- | --- |
| `CLAUDE.md` (root) | Every session | "Errors are JSON: `{ error: "ValidationError", issues }`" |
| `src/CLAUDE.md` | Working in `src/` | "Never import `fastify` in `store.ts`" |
| `test/CLAUDE.md` | Working in `test/` | "Name acceptance tests with the spec's AC id" |
| `specs/CLAUDE.md` | Working in `specs/` | "Scope Out is mandatory" |

A **SessionStart hook** also prints live state at the start of every session, so the AI never
starts blind:

```
## Factory state (from SessionStart hook)
Branch: feat/task-002-task-priorities
Uncommitted changes: 0
Specs:
- TASK-001-filter-and-paginate-tasks.md: ready
- TASK-002-task-priorities.md: ready
- TASK-003-due-dates-and-overdue.md: ready
Worktrees: 3
Reminder: no spec, no code. /ship-ticket <spec> for one ticket, /parallel-tickets for several.
```

Nobody re-pastes anything. A new teammate, or a new AI session, gets the same rules.

---

## 3. Isolation: a separate workspace for this ticket

**Traditional / ad-hoc.** You branch and work in your one checkout. If you also want to work on
TASK-003 at the same time, you stash, switch, and hope nothing gets mixed up. Two AI sessions in
the same folder overwrite each other's files.

**Factory.** Each ticket gets its own **git worktree**: a separate folder with its own branch,
sharing the same repo history.

```bash
npm run factory:wt -- new TASK-002
```

What you see:

```
Worktree ready:
  dir:    /home/you/software-factory-worktrees/task-002
  branch: feat/task-002-task-priorities
  spec:   specs/TASK-002-task-priorities.md
Run: (cd /home/you/software-factory-worktrees/task-002 && claude "/ship-ticket specs/TASK-002-task-priorities.md")
```

We did exactly this for TASK-002 and TASK-003 **at the same time**. Two sets of agents worked in
two folders, and `main` was never touched. To start several at once:

```bash
npm run factory:parallel -- TASK-002 TASK-003
```

---

## 4. Run the pipeline

From inside the worktree you type one command:

```
/ship-ticket specs/TASK-002-task-priorities.md
```

This is the orchestrator (`.claude/commands/ship-ticket.md`). It doesn't write code. It hands the
ticket to each stage agent in turn, and checks each one's output before moving on. Sections 5 to 9
show what each stage does.

```
 SPEC ─▶ PLAN+DESIGN ─▶ TEST (red) ─▶ BUILD (green) ─▶ REVIEW ─▶ PR
          planner        test-writer    builder          reviewer
```

---

## 5. Plan and Design (planner agent)

**Traditional.** A senior engineer might write a design doc for big features. For small ones,
design happens in the developer's head while typing. **Ad-hoc AI** jumps straight into code.

**Factory.** The **planner** reads the spec, the `CLAUDE.md` files and the actual source files, then
writes two sections into the spec. It can't write code. Its tools are limited to Read, Grep, Glob
and Edit, and its instructions limit its edits to the spec.

From the real TASK-002 spec, **Design** (abridged):

```markdown
**Data/type changes** (`src/tasks/schema.ts`)
- New `taskPriority = z.enum(["low", "medium", "high"])`
- `createTaskInput` and `updateTaskInput` gain `priority: taskPriority.optional()`
- `Task` interface gains `priority: TaskPriority`

**Validation**: exactly `low`, `medium`, `high`, case-sensitive. No coercion. `null` is a 400.

**Default lives in the store**: `priority: input.priority ?? "medium"`

**Rejected alternative:** `taskPriority.default("medium")` in the schema. It would make the
input type require `priority` and split defaults between schema and store.
```

And the **Implementation plan** lists files, ordered steps, a map from each AC to the tests that
will prove it, and **risks**. One risk it flagged:

> The AC3 test can fail at random because `updatedAt` may not change within the same millisecond.
> The test needs an `advancingClock()` helper.

That's a flaky-test bug caught **before a single line of code existed**.

---

## 6. Test first: red (test-writer agent)

**Traditional.** Tests are written after the code, if there's time. **Ad-hoc AI** writes code and
tests together. The tests then tend to check what the code *does* rather than what the spec
*requires*, so they pass by construction.

**Factory.** A different agent, the **test-writer**, writes tests **before** any code, straight
from the acceptance criteria. It may only touch `test/`. Real test names from TASK-002:

```
AC1: defaults priority to medium when omitted on create
AC2: creates a task with the given priority
AC3: PATCH with only priority updates it and bumps updatedAt
AC4: rejects invalid priority on POST
AC4: rejects invalid priority on PATCH
AC5: GET /tasks/:id and GET /tasks include priority on every task
```

Then it runs them and confirms they **fail for the right reason** (the feature doesn't exist yet):

```
$ npx vitest run
 Tests  6 failed | 37 passed (43)
```

That "red" run is saved to `.factory/runs/red-tests.log` as proof. Six new tests fail, and the 37
existing tests still pass. A test that has never failed proves nothing, so this step shows the
tests can actually catch the missing feature.

---

## 7. Build: green (builder agent)

**Traditional / ad-hoc.** The developer or AI writes code until it "looks right", runs the tests
(maybe), and if a test fails... sometimes the *test* gets "fixed".

**Factory.** The **builder** may only change `src/`. **It is not allowed to edit tests.** If a test
looks wrong, it must stop and say why. Its whole job is to make the red tests green with the
smallest change. The real diff for TASK-002 is just 7 lines:

```diff
+export const taskPriority = z.enum(["low", "medium", "high"]);
+export type TaskPriority = z.infer<typeof taskPriority>;
   ...
+  priority: taskPriority.optional(),          // create input
   ...
+    priority: taskPriority.optional(),        // update input
   ...
+  priority: TaskPriority;                     // Task type
   ...
+      priority: input.priority ?? "medium",   // store.create
   ...
+      ...(input.priority !== undefined && { priority: input.priority }),  // store.update
```

### While it works, the gates are watching

This is the biggest difference from both traditional and ad-hoc work. The checks aren't advice the
AI can ignore. They are **hooks**: programs that run automatically on every action and can
**block** it. The outputs below are real hook output, produced by sending each action to the
hooks in this repo (not captured from the PR #3 run, which ran its checks explicitly).

**After every file edit**, `check-edit.mjs` runs lint and the type checker. Suppose the builder
writes `priority: 5` before updating the type:

```
Verification failed after editing src/tasks/store.ts. Fix before continuing.

TypeScript errors:
src/tasks/store.ts(15,45): error TS2353: Object literal may only specify known properties,
and 'priority' does not exist in type 'Task'.
```

The error goes straight back to the AI, which fixes it in the same turn. No human sees it.

**Before any risky action**, `guard.mjs` checks what the AI is about to do. Here are four
shortcuts an AI might take to get green, and what actually happens:

| The AI tries to... | What happens |
| --- | --- |
| Lower the coverage threshold in `vitest.config.ts` | `Blocked: vitest.config.ts defines quality gates (types, lint, coverage). Do not weaken them to pass checks. Fix the code instead...` |
| Skip a failing test with `it.skip(...)` | `Blocked: test/tasks.test.ts would skip or focus tests (.skip/.only/.todo/xit). Tests must all run.` |
| Commit while skipping the checks: `git commit --no-verify` | `Blocked shell command (skipping git hooks).` |
| Paste an AWS key into `src/config.ts` | `Blocked: this edit to src/config.ts contains what looks like a secret (AWS access key). Read it from an environment variable instead...` |

The guard also blocks `cat .env`, `printenv`, force pushes, pushes to `main`, `rm -rf`, and edits
to the hooks themselves. The AI can't switch off its own safety checks.

**Before the AI may say "done"**, the Stop hook (`verify-on-stop.mjs`) runs the single gate
command:

```bash
npm run verify     # secret scan + lint + typecheck + all tests + coverage >= 90%
```

If it fails, the AI's first attempt to finish is **blocked**: it gets the error and has to keep
going. One limitation to know: to avoid an endless loop, Claude Code tells the hook when the AI is
already continuing because of a block (`stop_hook_active`), and the hook then lets it stop
without re-running verify. So the Stop gate forces at least one fix attempt but cannot by itself
guarantee green. That's why it isn't the only gate: `/ship-ticket` must see `exit: 0` in
`.factory/runs/latest-verify.log` before opening a PR, the git pre-commit hook re-runs the tests,
and CI re-runs `verify` on every PR. For TASK-002, verify passed:

```
Secret scan passed (51 files).
 Test Files  2 passed (2)
      Tests  43 passed (43)
Statements   : 100%
Branches     : 100%
Functions    : 100%
Lines        : 100%
```

The full output is saved to `.factory/runs/latest-verify.log` for a human to inspect.

---

## 8. Review (reviewer agent)

**Traditional.** A busy teammate skims the diff. They don't know the requirements in detail, and
they can't run every edge case in their head. **Ad-hoc AI** reviews its own work in the same chat,
and it usually approves itself.

**Factory.** The **reviewer** is a new agent with no memory of how the code was written. It reads
the spec and the diff, **runs `npm run verify` itself** (it doesn't trust earlier output), and
checks every AC with file and line evidence. From the real TASK-002 review:

```markdown
**Verdict:** APPROVE
- [pass] AC1: `src/tasks/store.ts:17` `priority: input.priority ?? "medium"`; test `AC1: defaults priority...`
- [pass] AC4: `z.enum` with `.optional()` only (no nullable, no transform), so "urgent", "HIGH", 1, null are 400
- [pass] Scope: no sort/filter by priority, `routes.ts` untouched, no new dependencies
- [pass] No weakened tests, thresholds, lint rules or tsconfig flags; no `.skip/.only`; no secrets
- [nit] `test/tasks.test.ts:107` `PrioritizedTask` alias is a red-phase leftover; optional cleanup.
```

If the verdict is **CHANGES REQUESTED**, the orchestrator sends the findings back to the builder and
reviews again (at most twice, then it stops and asks a human).

You can run the same read-only review on any branch yourself:

```
/review-pr
```

---

## 9. Commit, CI and the pull request

**Traditional / ad-hoc.** You commit (maybe with `--no-verify` because the hook is slow), push, open
a PR, and CI tells you 10 minutes later that lint failed.

**Factory.** Three more layers, each a deterministic check:

**1. Git hooks on your machine** (installed automatically by `npm install`):

```
$ git commit -m "wip stuff"
commit-msg: subject must start with 'TASK-NNN:' (or factory:/chore:/docs:/fix:). Got: wip stuff

$ git commit -m "TASK-002: Task priorities"
pre-commit: secret scan
Secret scan passed (4 files).
pre-commit: lint + typecheck + tests
      Tests  43 passed (43)
```

**2. CI on GitHub** re-runs everything on a clean machine, plus one more rule:
*"if `src/**/*.ts` changed, a `specs/TASK-*.md` must change too, and it must contain
`**Verdict:** APPROVE`."* No spec, no merge.

**3. The PR itself** is assembled by `/ship-ticket` from the template, and carries everything a
human reviewer needs:

- link to the spec (requirements, Design, Plan, Review notes)
- acceptance criteria checklist
- red -> green proof: `6 failed | 37 passed` -> `43 passed`
- reviewer verdict and nits
- trace summary (`npm run factory:trace`) showing every tool call and anything that was blocked,
  when the run happened inside Claude Code's hook runner. PR #3's run did not, so its PR carries
  the red and green test logs instead of a trace.

See it for real: [PR #3: TASK-002: Task priorities](https://github.com/majidraza1228/software-factory/pull/3).

---

## 10. Your job as the human reviewer

The factory doesn't remove the human. It moves the human to where judgment matters most.
Before you read the diff, check these in order:

1. **CI is green** (both checks).
2. **The spec's acceptance criteria** say what you actually wanted.
3. **The Design section**: do you agree with the choices and the rejected alternative?
4. **Review notes**: is every AC marked pass with evidence? Any nits worth fixing?
5. **The trace** (`npm run factory:trace`): were there blocked attempts? Repeated blocks point to a
   rule to add to `CLAUDE.md`.
6. **Then the diff.** By now it should be small and unsurprising.

Then merge.

---

## 11. The full comparison

| Stage | Traditional SDLC | Ad-hoc AI prompting | Software Factory (this repo) |
| --- | --- | --- | --- |
| Requirements | Ticket title + hallway conversation | Typed into a chat, then lost | `specs/TASK-NNN.md`: numbered, testable ACs + scope Out (`/new-spec`) |
| Project knowledge | Wiki, people's heads | Re-pasted every session | Root + nested `CLAUDE.md`, SessionStart hook |
| Workspace | One checkout, stash and switch | Same folder, sessions collide | One git worktree per ticket; parallel tickets safe |
| Design | Sometimes a doc; often in someone's head | Skipped | `planner` writes Design + Plan + risks into the spec |
| Tests | After the code, if time allows | Written with the code, pass by construction | `test-writer` writes them first; must fail first (red log saved) |
| Implementation | Developer codes until it "looks right" | AI codes until it says "done!" | `builder` changes `src/` only, can't touch tests |
| Quality checks | Run manually, often skipped | Run if you remember to ask | Hooks: lint+types per edit, verify before "done", guard blocks shortcuts |
| Secrets | Code review, maybe | Nothing | Guard hook + pre-commit scan + CI scan |
| Code review | Teammate skims diff | AI approves its own work | Fresh `reviewer` agent re-runs checks, cites file:line per AC |
| CI | Lint/tests | Lint/tests | Same `verify` + "approved spec required" rule |
| PR contents | Diff + description | Diff | Diff + spec + design + red/green proof + verdict + trace |
| Human effort | Everything | Prompting + catching mistakes | Approve the spec, review a pre-verified PR, merge |

### What changes for a developer, day to day

- **You write less code and more intent.** Your main artifact is the spec. Getting the ACs right is
  the job.
- **You stop babysitting.** You don't watch each prompt. The gates catch regressions, and you look
  at the result.
- **You review evidence, not just diffs.** Every PR arrives with proof that it meets the spec.
- **Mistakes become rules.** When something slips through, you add a line to `CLAUDE.md`, a hook
  rule, or a skill, and it never slips through again. Ad-hoc prompting doesn't improve this way.

---

## Quick reference

```bash
# one-time
npm install                       # also installs git hooks
npm run verify                    # the single gate everything uses

# per ticket
/new-spec <idea>                  # write the spec (then a human edits it)
npm run factory:wt -- new TASK-NNN
/ship-ticket specs/TASK-NNN-*.md  # plan -> design -> red -> green -> review -> PR

# several tickets at once
/parallel-tickets TASK-002 TASK-003
npm run factory:parallel -- TASK-002 TASK-003   # headless, one worktree each

# inspect before reviewing
npm run factory:trace
cat .factory/runs/latest-verify.log
/review-pr
```

To set this up in another repository, follow [`PLAYBOOK.md`](../PLAYBOOK.md). For the stage map
with exit criteria, see [`sdlc-pipeline.md`](sdlc-pipeline.md).
