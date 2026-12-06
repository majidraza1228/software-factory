---
id: TASK-002
title: Task priorities
status: in_review
owner: majidraza1228
---

# TASK-002: Task priorities

## Problem
Every task looks equally important. Users can't mark what must happen first, so clients can't
highlight urgent work. We need a priority on each task that can be set on create and changed later.

## Scope
- In: a `priority` field (`low` | `medium` | `high`) on tasks, settable on `POST /tasks` and
  `PATCH /tasks/:id`, returned everywhere a task is returned.
- Out: sorting or filtering the list by priority (the list query is TASK-001's surface and will
  get a priority sort in a later ticket), priority-based notifications, numeric priorities.

## Acceptance criteria
- [x] AC1: Given no `priority` in the body, when I `POST /tasks`, then the created task has `priority: "medium"`.
- [x] AC2: Given `priority: "high"` in the body, when I `POST /tasks`, then the task is created with `priority: "high"`.
- [x] AC3: When I `PATCH /tasks/:id` with `{ "priority": "low" }`, then the task's priority is `low`,
      `updatedAt` changes, and the other fields are unchanged. `{ "priority": ... }` alone is a valid PATCH body.
- [x] AC4: When I `POST` or `PATCH` with a priority that is not `low`, `medium` or `high` (e.g. `"urgent"`,
      `"HIGH"`, `1`, `null`), then I get 400 `{ error: "ValidationError", issues }`.
- [x] AC5: `GET /tasks/:id` and `GET /tasks` include `priority` on every task.

## API / interface changes
`Task` gains `priority: "low" | "medium" | "high"`. Create and update bodies accept optional `priority`.
Non-breaking: existing clients that omit it get `medium`.

## Non-functional
- No new dependencies. Priority values are case-sensitive lowercase.

## Design
**Data/type changes** (`src/tasks/schema.ts`)
- New `export const taskPriority = z.enum(["low", "medium", "high"]);` and
  `export type TaskPriority = z.infer<typeof taskPriority>;` (mirrors `taskStatus`).
- `createTaskInput` gains `priority: taskPriority.optional()`.
- `updateTaskInput` gains `priority: taskPriority.optional()` inside the object, before the existing
  `.refine(...)`, so `{ "priority": "low" }` alone has one key and passes the non-empty check.
- `Task` interface gains `priority: TaskPriority` (required on every stored/returned task), in the
  same edit as the schema change.

**API contract**
- `POST /tasks` body: `{ title: string, description?: string, priority?: "low" | "medium" | "high" }`.
  Omitted `priority` -> stored as `"medium"`. Response 201 with the full task:
  `{ id, title, description, status, priority, createdAt, updatedAt }`.
- `PATCH /tasks/:id` body: any non-empty subset of `{ title, description, status, priority }`.
  Setting `priority` replaces it; omitted `priority` leaves it unchanged. Any successful update sets
  `updatedAt = now()`. Response 200 with the full task; unknown id -> 404 `{ error: "NotFound" }`
  (validation runs first, so an invalid body on an unknown id is still 400, as today).
- `GET /tasks/:id` and `GET /tasks` return tasks with `priority`; list keeps `{ data }` shape
  (no sorting/filtering by priority; that is out of scope).

**Validation and error rules**
- Exactly the strings `low`, `medium`, `high`, case-sensitive. Anything else (`"urgent"`, `"HIGH"`,
  `""`, `1`, `null`, arrays, objects) fails Zod -> 400 `{ error: "ValidationError", issues }` via the
  existing `validationError()` helper. No coercion, no trimming, no lowercasing.
- `null` is not "unset": `.optional()` accepts only `undefined`/absent, so `null` is a 400 (AC4).

**Default lives in the store.** `TaskStore.create` sets `priority: input.priority ?? "medium"`,
same pattern as `description ?? ""`. `TaskStore.update` adds
`...(input.priority !== undefined && { priority: input.priority })`.

**Rejected alternative:** `taskPriority.default("medium")` in `createTaskInput`. It would make the
inferred `CreateTaskInput` require `priority` (z.infer is the output type), forcing every direct
`store.create(...)` caller to pass it, and it splits defaulting between schema (priority) and store
(description, status). Keeping the default in the store keeps one place for defaults and keeps the
input type honest about what clients may omit.

## Implementation plan
**Files**
- `src/tasks/schema.ts`: add `taskPriority` enum + `TaskPriority` type; optional `priority` on create
  and update inputs; required `priority` on `Task`.
- `src/tasks/store.ts`: default `"medium"` on create; apply `priority` on update.
- `src/tasks/routes.ts`: no change expected (routes already pass parsed bodies through). Touch only if
  typecheck demands it.
- `test/tasks.test.ts`: AC-named tests for AC1..AC5, plus an `advancingClock()` helper (does not exist
  yet) so AC3 can prove `updatedAt` changes deterministically.
- `specs/TASK-002-task-priorities.md` / `specs/README.md`: status updates by each stage.

**Steps**
1. Schema: add `taskPriority` / `TaskPriority` next to `taskStatus`.
2. Schema: add `priority: taskPriority.optional()` to `createTaskInput` and to the object inside
   `updateTaskInput` (keep the `.refine` after it).
3. Schema: add `priority: TaskPriority` to the `Task` interface (same edit as step 2).
4. Store: in `create`, set `priority: input.priority ?? "medium"`.
5. Store: in `update`, spread `priority` when `input.priority !== undefined`.
6. Tests (test-writer, before steps 1-5 per pipeline): add `advancingClock()` in `test/tasks.test.ts`
   (returns a `() => Date` that advances by e.g. 1s per call from a fixed epoch) and, for AC3, build
   the app with `buildApp({ store: new TaskStore(advancingClock()) })`.
7. Tests: write the AC1..AC5 tests below; confirm they fail (red) before the src change.
8. Run `npm run verify`; fix until green. No routes change unless typecheck requires.

**Test map**
- AC1 -> `it("AC1: defaults priority to medium when omitted on create")`: POST `{ title }`, 201,
  `priority === "medium"`; assert exact key set of the response
  (`id,title,description,status,priority,createdAt,updatedAt`).
- AC2 -> `it("AC2: creates a task with the given priority")`: POST `{ title, priority: "high" }`,
  201, `priority === "high"`.
- AC3 -> `it("AC3: PATCH with only priority updates it and bumps updatedAt")`: advancing clock;
  create, PATCH `{ priority: "low" }`, 200; response `toEqual({ ...created, priority: "low",
  updatedAt: <new> })` with `updatedAt !== created.updatedAt` (proves other fields unchanged and the
  body alone is valid).
- AC4 -> `it("AC4: rejects invalid priority on POST")` and `it("AC4: rejects invalid priority on
  PATCH")`: loop over `["urgent", "HIGH", 1, null]`, each 400 with `error: "ValidationError"` and a
  non-empty `issues` array. PATCH case: also GET afterwards shows priority unchanged.
- AC5 -> `it("AC5: GET /tasks/:id and GET /tasks include priority on every task")`: create one with
  default and one with `"high"`; GET by id returns `priority`; every item in `GET /tasks` `data` has
  a `priority` in `low|medium|high` and the values match what was created.

**Risks**
- Backward compat: clients omitting `priority` must get `"medium"` on create and keep their existing
  priority on PATCH. Do not default `priority` in `updateTaskInput` (that would reset it to medium on
  every PATCH that omits it).
- `null` must be a 400, not treated as "unset": do not use `.nullish()`/`.nullable()`.
- Do not add `.toLowerCase()`/transform: `"HIGH"` must be rejected (AC4, Non-functional).
- `exactOptionalPropertyTypes`: use the conditional spread pattern in `update`, never assign
  `priority: undefined`.
- AC3 flakiness: with the default real clock, create and PATCH can land in the same millisecond, so
  `updatedAt` may not change. The test must inject `advancingClock()`; no `setTimeout`.
- Existing tests: `GET /tasks/:id` test uses `toEqual(task)`; still passes since both sides include
  `priority`. Any exact-key assertion elsewhere must add `priority`.
- Merge conflicts with parallel tickets: TASK-001 (list query in `schema.ts`/`store.ts`/`routes.ts`)
  and TASK-003 (new `dueDate` field on the same schema, `Task` interface and store `create`/`update`)
  touch the same lines. Keep edits minimal and localized; whoever merges second rebases.
- Out of scope: no priority sort/filter on `GET /tasks`, no numeric priorities.

## Review notes
**Verdict:** APPROVE

Reviewed the uncommitted diff (`src/tasks/schema.ts`, `src/tasks/store.ts`, `test/tasks.test.ts`, this spec)
on `feat/task-002-task-priorities`; no untracked files. `npm run verify` run by reviewer: secret scan
passed (51 files), lint and typecheck clean, 43/43 tests passed, coverage 100% statements/branches/functions/lines.

- [pass] AC1: `src/tasks/store.ts:17` `priority: input.priority ?? "medium"`; test `AC1: defaults priority to medium when omitted on create` (exact key set asserted).
- [pass] AC2: `src/tasks/schema.ts:12` optional `priority` on create; test `AC2: creates a task with the given priority`.
- [pass] AC3: `src/tasks/schema.ts:21` priority inside the object before `.refine`, `src/tasks/store.ts:41` conditional spread; test `AC3: PATCH with only priority...` uses `advancingClock()` and `toEqual` on the full task.
- [pass] AC4: `z.enum` with `.optional()` only (no nullable, no transform), so `"urgent"`, `"HIGH"`, `1`, `null` are 400 via the existing `validationError()`; two `AC4:` tests (POST and PATCH), PATCH also proves the stored priority is unchanged.
- [pass] AC5: test `AC5: GET /tasks/:id and GET /tasks include priority on every task`; list keeps the `{ data }` shape.
- [pass] Scope: no sort/filter by priority, `routes.ts` untouched, no new dependencies, layering respected (no fastify in store).
- [pass] Backward compat: omitted priority defaults on create only; PATCH without priority keeps it; existing tests unchanged and green.
- [pass] No weakened tests, thresholds, lint rules or tsconfig flags; no `.skip/.only`; no secrets.
- [nit] `test/tasks.test.ts:107` `PrioritizedTask = Task & { priority: string }` is a red-phase leftover; now that `Task` has `priority`, plain `Task` could be used (and would type `priority` as the enum). Optional cleanup.
- [nit] `specs/README.md:12` still lists TASK-002 as `ready`; the plan says each stage updates it. Set it to `in_review` (or `done` on merge).
- [nit] The branch is one commit behind `factory/v2-sdlc-pipeline` (`7f1294d`, red-test log change); rebase before opening the PR.
- [info] `npm run factory:trace` shows only guardrail blocks on `src/config.ts`, `.env` etc., none of which relate to this diff; edit checks 0 pass / 0 fail; verify gate pass.

### Post-merge fix (after PR #4)
A conflict resolution in "Merge branch 'main' into feat/task-003-due-dates-and-overdue" (4e0e747)
kept TASK-003's lines in `src/tasks/schema.ts` and `src/tasks/store.ts` and dropped TASK-002's
`priority`. PR #4 was merged with red CI, so `main` failed the TASK-002 tests (6 failures).
The fix restores `taskPriority` on the schema, the `Task` type, `store.create` (default `medium`)
and `store.update`, and moves the exact task key list into `test/task-shape.ts` so the next
ticket that adds a field changes one place. AC1-AC5 pass again; `npm run verify`: 105/105, 100% coverage.
**Verdict:** APPROVE (fix restores the approved behaviour; no new scope)
