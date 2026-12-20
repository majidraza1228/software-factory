# Developer Guide: using the Software Factory day to day

This guide is for a developer who is **already working in a repo that has the factory installed**.
For first-time setup, see [GETTING-STARTED.md](GETTING-STARTED.md).

---

## The one rule

> **No spec, no code.**

Every change starts as a spec file in `specs/`. Once the spec exists and you have approved its
acceptance criteria, you type one command and the factory builds it: plan, tests, code, review, PR.
You come back to read the diff and merge.

---

## Your role vs. the factory's role

| You do | The factory does |
| --- | --- |
| Describe the feature in one sentence | Write the spec with testable ACs |
| Edit the ACs until they say exactly what you want | Plan the design and implementation order |
| Approve the spec (Slack or session) | Write the failing tests |
| Review the diff and merge the PR | Write the code until tests pass |
| Intervene when something is blocked | Independently review its own work |
| | Open the PR with verdict and verify log |

The factory never touches `main`, never skips tests, never weakens coverage thresholds, and never
commits code with lint or type errors. Those guarantees are enforced by hooks that run on every
edit — not by convention.

---

## Step-by-step: from idea to merged PR

### Step 1 — Write the spec

```
/new-spec "Users can filter tasks by assignee"
```

The factory reads the codebase, picks the next `TASK-NNN` id, and writes
`specs/TASK-NNN-filter-by-assignee.md` with:
- **Problem** — why this matters
- **Scope In / Out** — what is and isn't built (the Out list is what stops over-building)
- **Acceptance criteria** — each one is Given/When/Then and testable by an automated HTTP call
- **API changes** — exact request/response shapes
- **Assumptions** — what it inferred that you should confirm

Then it asks for approval (via Slack if configured, otherwise in the session):
> "Spec TASK-006 filter-by-assignee: 1) GET /tasks?assignee=ID filters by assignee.
> 2) Unknown assignee returns empty list not 404. Out: bulk assign, sorting. Approve?"

**Your job at this step:** read the ACs and the Out list. If an AC is wrong, say so. If a scope
item is missing from Out, add it. The spec is the contract — fixing it here is free; fixing it
after the code is written is expensive.

The spec file stays `status: ready` until you approve. You can edit it directly before approving.

---

### Step 2 — Ship the ticket

Create an isolated worktree so `main` is never touched and other tickets can run in parallel:

```bash
npm run factory:wt -- new TASK-006
cd ../my-app-worktrees/task-006
```

Then start the pipeline in the worktree:

```
/ship-ticket specs/TASK-006-filter-by-assignee.md
```

The factory runs five sub-agents in sequence. You do not need to watch:

| Sub-agent | What it does | Spec status after |
| --- | --- | --- |
| **planner** (Opus) | Reads the spec + all files it will touch. Writes Design and Implementation plan into the spec. Surfaces open questions. | `planned` |
| **test-writer** (Sonnet) | Writes one failing test per AC, named `AC1: ...`. Runs them to confirm they fail for the right reason. | `in_progress` |
| **builder** (Sonnet) | Makes the failing tests pass with the smallest change to `src/`. Runs `npm run verify` until it exits 0. | `in_review` |
| **reviewer** (Opus) | Reads only the diff and the spec — no memory of the build. Re-runs `npm run verify`. Checks every AC has a named test, nothing out-of-scope was built, backward compat holds. | verdict in spec |
| **orchestrator** | Commits, pushes branch, opens PR with the reviewer verdict and verify log. | PR open |

If the planner finds ambiguity it pauses and asks (Slack or session). Answer and it continues.
If the reviewer requests changes, the builder fixes them. This loops at most twice, then stops
and reports.

---

### Step 3 — Review and merge

You get a Slack notification (if configured) or a PR link in the session. Before merging:

1. **Read the spec's Review notes** — the reviewer's per-AC findings are your summary of what was built.
2. **Check `.factory/runs/latest-verify.log`** — must show `exit: 0`.
3. **Run `npm run factory:trace`** — shows every hook event: what was blocked, what edits passed lint/typecheck.
4. **Read the diff** — focus on `src/`. Tests are in `test/`; the builder cannot edit them once written.
5. CI must be green (same `npm run verify` the hooks ran).

If anything looks wrong: comment on the PR, or fix it on the branch and re-run `/ship-ticket`
from the worktree (it picks up where it left off at the failing stage).

After merging: clean up the worktree.

```bash
cd ../my-app && npm run factory:wt -- remove TASK-006
```

---

## Running multiple tickets at once

If two specs touch different files, build them in parallel:

```
/parallel-tickets TASK-006 TASK-007
```

This creates one worktree per ticket and ships them simultaneously. You get one PR per ticket.

**Conflict warning:** if two specs edit the same file (e.g., both add a field to `schema.ts`),
`/parallel-tickets` will warn you. The safe path is to merge the first PR before starting the
second, so the second rebases on the updated `main`.

---

## What the guardrails protect you from

You never need to tell the factory "don't do X". The hooks block it automatically:

| Attempted action | What happens |
| --- | --- |
| Edit `.env`, `package-lock.json`, CI workflows, hook scripts | Blocked immediately with the reason |
| Write a secret (API key pattern) into source or tests | Blocked before the edit lands |
| Add `.skip`, `.only`, `.todo` to a test | Blocked; tests must all run |
| Lower a coverage threshold or weaken `tsconfig` | Blocked; fix the code, not the gate |
| Commit with lint or type errors | Blocked at Stop; builder must fix first |
| Force-push or push directly to `main` | Blocked |
| `rm -rf` | Blocked |
| `git commit --no-verify` | Blocked |

If you see "Blocked: ..." during a session, that is the factory working as designed. Fix the
code, not the gate. Only a human (you) can change hooks and quality configs.

---

## When to intervene

| Situation | What to do |
| --- | --- |
| Planner asks an open question | Answer it in the session or via Slack |
| Reviewer requests changes | The builder loops automatically; watch for the second PR status update |
| Builder loops twice and still fails | Stop, read the reviewer findings, fix the spec or the failing code by hand, then resume `/ship-ticket` |
| A hook blocks something you need to change | Edit the relevant config file yourself (hooks and CI are human-owned) |
| `npm run verify` shows a flaky test | Fix the test first; never commit a red run |
| Spec ACs are wrong after code is built | Update the spec ACs and re-run the reviewer: `use the reviewer sub-agent on specs/TASK-NNN-*.md` |

---

## Quick reference

```bash
# Everyday commands (run inside Claude):
/new-spec "one-sentence idea"           # write and approve the spec
/ship-ticket specs/TASK-NNN-*.md        # run the full pipeline (must be in a worktree)
/parallel-tickets TASK-NNN TASK-MMM     # ship several at once

# Terminal commands (run in the repo or worktree):
npm run factory:wt -- new TASK-NNN      # create isolated worktree + branch
npm run factory:wt -- remove TASK-NNN   # clean up after merge
npm run factory:trace                   # what the hooks saw and blocked
npm run verify                          # the same check CI runs (TS + Python)
cat .factory/runs/latest-verify.log     # last verify: must show exit: 0
```

---

## The spec lifecycle

```
ready  →  planned  →  in_progress  →  in_review  →  done
 ↑           ↑              ↑              ↑           ↑
you       planner      test-writer      builder    PR merged
approve              (red tests)     (green verify)
```

The spec's `status` field in the front-matter is the single source of truth. The SessionStart hook
prints it at the top of every session so you always know what is in flight.

---

## Going deeper

| Resource | What it covers |
| --- | --- |
| [WORKFLOW.md](WORKFLOW.md) | The pipeline in diagrams (idea → PR, safety gates, status state machine) |
| [WALKTHROUGH.md](WALKTHROUGH.md) | One ticket built end to end, with every hook event shown |
| [SLACK-APPROVALS.md](SLACK-APPROVALS.md) | Approving specs and permission prompts from your phone |
| [PLAYBOOK.md](../PLAYBOOK.md) | Installing the factory into a new repo (`/new-factory`) |
| `specs/_template.md` | The spec template — reference when writing ACs by hand |
