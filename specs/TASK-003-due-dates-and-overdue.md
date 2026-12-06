---
id: TASK-003
title: Due dates and overdue flag
status: in_review
owner: majidraza1228
---

# TASK-003: Due dates and overdue flag

## Problem
Tasks have no deadline, so nobody can tell what is late. We need an optional due date per task
and a server-computed `overdue` flag so every client agrees on what "late" means.

## Scope
- In: optional `dueDate` (calendar date, `YYYY-MM-DD`) on create and update, clearable with `null`;
  a computed, read-only `overdue` boolean on every task response.
- Out: times of day and time zones (dates are compared in UTC), filtering or sorting by due date
  (list query is TASK-001's surface), reminders, recurring tasks.

## Acceptance criteria
- [x] AC1: Given no `dueDate`, when I `POST /tasks`, then the task has `dueDate: null` and `overdue: false`.
- [x] AC2: Given `dueDate: "2026-12-31"`, when I `POST /tasks`, then the task is returned with that `dueDate`.
- [x] AC3: When I `PATCH /tasks/:id` with `{ "dueDate": "2027-01-15" }` the due date changes; with
      `{ "dueDate": null }` it is cleared to `null`. `dueDate` alone is a valid PATCH body.
- [x] AC4: `overdue` is `true` only when `dueDate` is before today's UTC date (from the store's clock)
      **and** `status` is not `done`. Due today is not overdue. A `done` task is never overdue.
- [x] AC5: Invalid `dueDate` values (`"2026-13-01"`, `"2026-02-30"`, `"31-12-2026"`, `"2026-12-31T10:00:00Z"`,
      `20261231`, `""`) return 400 `{ error: "ValidationError", issues }`.
- [x] AC6: A client cannot set `overdue`: an `overdue` key in a POST or PATCH body is ignored.
- [x] AC7: `GET /tasks/:id` and `GET /tasks` include `dueDate` and `overdue` on every task, computed at
      read time (a task becomes overdue when the clock passes its due date, with no write needed).

## API / interface changes
`Task` gains `dueDate: string | null` and `overdue: boolean`. Create/update accept optional `dueDate`.
Non-breaking and additive.

## Non-functional
- No new dependencies. Overdue is computed from the injected clock, never `new Date()` inline.

## Design

### Data / type changes (`src/tasks/schema.ts`)
- New reusable schema: `export const dueDate = z.string().date().nullable();`
  (Zod 3.25 `string().date()` accepts only strict `YYYY-MM-DD` that is a real calendar date,
  leap years included; verified: `2026-02-30`, `2027-02-29`, `2026-13-01`, `31-12-2026`,
  `2026-12-31T10:00:00Z`, `""`, `20261231` all fail; `2028-02-29` and `null` pass. No trimming.)
- `createTaskInput` gains `dueDate: dueDate.optional()`.
- `updateTaskInput` gains `dueDate: dueDate.optional()` inside the object, before the existing
  `.refine(...)`, so `{ "dueDate": "..." }` and `{ "dueDate": null }` alone are valid bodies.
- `Task` interface gains `dueDate: string | null;` and `overdue: boolean;` (same edit as the schemas).
- New internal type in `store.ts`: `type StoredTask = Omit<Task, "overdue">`. The store persists
  `dueDate` but **never persists `overdue`**; it is derived on every read.

### Overdue rule (store, pure)
- `today = this.now().toISOString().slice(0, 10)` (UTC calendar date from the injected clock).
- `overdue = task.dueDate !== null && task.dueDate < today && task.status !== "done"`.
  Lexicographic compare is correct because both sides are zero-padded `YYYY-MM-DD`.
- Due today -> `false`. `done` -> always `false`. No `dueDate` -> `false`.
- Implemented once as a private `present(task: StoredTask): Task` that returns
  `{ ...task, overdue }`; `create`, `get`, `list`, `update` all return through it, each call reading
  the clock at that moment (so a GET after the clock advances shows the new value with no write).

### API contract
| Endpoint | Change |
| --- | --- |
| `POST /tasks` | Optional `dueDate: "YYYY-MM-DD" \| null`; omitted or `null` -> stored `null`. 201 body is the full `Task`. |
| `PATCH /tasks/:id` | Optional `dueDate: "YYYY-MM-DD" \| null`; string sets it, `null` clears it, absent leaves it unchanged. `updatedAt` changes as for any field. |
| `GET /tasks/:id`, `GET /tasks` | Every task includes `dueDate` and `overdue`. List shape `{ data }` unchanged (no `meta` change in this ticket). |

Task response shape (exact keys): `{ id, title, description, status, dueDate, overdue, createdAt, updatedAt }`.

### Validation and errors
- Any `dueDate` that is not `null` or a valid `YYYY-MM-DD` date -> 400
  `{ error: "ValidationError", issues }` via the existing `validationError()` path. No new error types.
- `overdue` (and any other unknown key) in a POST/PATCH body is stripped by Zod's default
  `z.object` behaviour, so it is ignored. Consequence: a PATCH body of only `{ "overdue": true }`
  becomes `{}` after parsing and is rejected 400 by the existing "at least one field" refine; that
  is consistent with "ignored" and with current behaviour for unknown-only bodies.
- No bounds on the date range beyond what `string().date()` enforces (past dates are allowed;
  they are simply overdue).

### Rejected alternative
Storing `overdue` on the record and recomputing it on writes (or with a timer). Rejected: it goes
stale the moment the clock passes the due date without a write (fails AC7), duplicates state, and a
timer breaks deterministic tests. Also rejected: hand-rolled regex + `Date.parse` round-trip
validation; `z.string().date()` already does strict calendar validation with no new dependency.

## Implementation plan

**Files**
- `src/tasks/schema.ts`: add `dueDate` schema, add it to create/update inputs, add `dueDate` + `overdue` to `Task`.
- `src/tasks/store.ts`: `StoredTask` type, persist `dueDate`, derive `overdue` in a private `present()` from `this.now()`.
- `src/tasks/routes.ts`: no change expected (validation and responses already flow through schema/store). Touch only if typecheck demands.
- `test/due-dates.test.ts` (new): AC1-AC7 tests, with a local controllable clock helper.
- `test/tasks.test.ts`: only if an existing exact-shape assertion breaks (currently none: it uses `toMatchObject` / round-trip `toEqual`).

**Steps**
1. `schema.ts`: add `export const dueDate = z.string().date().nullable();`; add `dueDate: dueDate.optional()`
   to `createTaskInput` and to the object inside `updateTaskInput` (keep the `.refine`); add
   `dueDate: string | null` and `overdue: boolean` to `Task`.
2. `store.ts`: change the map to `Map<string, StoredTask>` where `StoredTask = Omit<Task, "overdue">`.
3. `store.ts`: add `private today(): string` (`this.now().toISOString().slice(0, 10)`) and
   `private present(t: StoredTask): Task` applying the overdue rule from Design.
4. `store.ts` `create`: set `dueDate: input.dueDate ?? null`; return `this.present(task)`.
5. `store.ts` `update`: add `...(input.dueDate !== undefined && { dueDate: input.dueDate })` (lets `null`
   through to clear); return `this.present(updated)`.
6. `store.ts` `get` / `list`: map results through `present()` (`get` returns `undefined` unchanged when missing;
   `list` keeps the `createdAt` sort, then maps).
7. Tests (test-writer, red first): create `test/due-dates.test.ts`. Define a settable clock in the test file,
   e.g. `function testClock(start: string) { let t = new Date(start); return { now: () => new Date(t.getTime()), set: (iso: string) => { t = new Date(iso); } }; }`
   (there is no shared `advancingClock` helper in the repo yet; keep it local, or add `test/helpers.ts` if the
   test-writer prefers). Build the app per test with `buildApp({ store: new TaskStore(clock.now) })`.
8. Run `npm run verify`; fix until green (coverage thresholds 90/90/85/90 must hold: every branch of the
   overdue rule is covered by AC4 cases).

**Test map** (all in `test/due-dates.test.ts`)
- AC1: `it("AC1: defaults dueDate to null and overdue to false")`, exact-key `toEqual` on the created task shape.
- AC2: `it("AC2: creates a task with a dueDate")`.
- AC3: `it("AC3: patches dueDate to a new date")`, `it("AC3: clears dueDate with null")`, `it("AC3: accepts dueDate alone as a PATCH body")` (also asserts other fields unchanged).
- AC4: `it("AC4: is overdue when dueDate is before today UTC and not done")`, `it("AC4: is not overdue when due today")`,
  `it("AC4: is never overdue when done")`, `it("AC4: uses the UTC date of the store clock")` (clock at e.g. `2026-12-31T23:30:00Z` with dueDate `2026-12-31` -> false; at `2027-01-01T00:00:00Z` -> true).
- AC5: `it.each([...])("AC5: rejects invalid dueDate %j on POST")` and the same on PATCH, covering
  `"2026-13-01"`, `"2026-02-30"`, `"31-12-2026"`, `"2026-12-31T10:00:00Z"`, `20261231`, `""`; assert 400 and body keys `error` + `issues`.
- AC6: `it("AC6: ignores overdue in a POST body")` (POST past dueDate with `overdue: false` -> response `overdue: true`; POST future with `overdue: true` -> `false`),
  `it("AC6: ignores overdue in a PATCH body")` (PATCH `{ title, overdue: true }` -> overdue unchanged/false).
- AC7: `it("AC7: GET /tasks/:id and GET /tasks include dueDate and overdue")`, `it("AC7: becomes overdue when the clock passes the due date without a write")`
  (create with dueDate D under clock D, assert false; set clock to D+1 day, GET by id and list both show `true`, `updatedAt` unchanged).

**Risks**
- Persisting `overdue` (or computing it only in `create`/`update`) would pass AC1-AC6 but fail AC7; `get` and `list` must call `present()`.
- Comparing against local time (`getDate()`, `toLocaleDateString`) instead of `toISOString().slice(0, 10)`: off-by-one near midnight. Never call `new Date()` outside the store's default clock.
- Using `input.dueDate ?? existing` or a truthiness check in `update` would make `null` unable to clear; must be `!== undefined`.
- `exactOptionalPropertyTypes`: `dueDate` in `UpdateTaskInput` is `string | null | undefined`; spread pattern above type-checks, assigning `undefined` into `StoredTask` does not.
- Leaking the internal `StoredTask` (without `overdue`) from any public store method breaks the response shape; all public returns are `Task`.
- PATCH with only `{ "overdue": true }` returns 400 (empty after strip); tests for AC6 must include a real field.
- Parallel work: TASK-002 (priority) edits the same `schema.ts` / `store.ts` lines (`Task`, create/update); expect a mechanical merge conflict, resolve by keeping both fields.
- `specs/README.md` status table still says `ready` for TASK-003; this stage was scoped to the spec file only, so the orchestrator should update the table.

## Review notes
**Verdict:** APPROVE

Reviewed the uncommitted diff on `feat/task-003-due-dates-and-overdue` (`src/tasks/schema.ts`, `src/tasks/store.ts`,
new `test/due-dates.test.ts`, this spec). `npm run verify` re-run by the reviewer: secret scan passed (51 files),
lint and typecheck clean, 3 test files / 66 tests passed, coverage 100% statements/branches/functions/lines.

- [pass] AC1: `store.ts:21` defaults `dueDate` to `null`; `present()` gives `overdue: false`. Test "AC1: defaults
  dueDate to null and overdue to false" asserts exact keys and full shape.
- [pass] AC2: `schema.ts:7,12`; tests "AC2: creates a task with a dueDate", "AC2: accepts an explicit null dueDate on create".
- [pass] AC3: `schema.ts:21` inside the object before `.refine`; `store.ts:48` uses `!== undefined` so `null` clears.
  Tests cover set, clear, dueDate-only body (full `toEqual`, other fields unchanged), and omission leaves it unchanged.
- [pass] AC4: `store.ts:64-66` compares against `this.now().toISOString().slice(0, 10)` (UTC, injected clock) and
  excludes `done`. Tests cover past/todo, past/in_progress, due today, future, done (and reopened), UTC midnight boundary.
- [pass] AC5: `z.string().date()`; `it.each` over all six listed values on POST and PATCH asserts 400 with exactly
  `error` + `issues`, and that nothing was created/changed. Leap day `2028-02-29` accepted.
- [pass] AC6: `overdue` is stripped by default `z.object`; never read from input. Tests on POST and PATCH in both directions.
- [pass] AC7: `get` and `list` return through `present()` (`store.ts:32-37`), so overdue is computed at read time;
  test advances the clock and checks GET by id and list with `updatedAt` unchanged.
- [pass] Scope: no filtering/sorting by due date, no times/time zones; `routes.ts` untouched; no new dependencies;
  list shape `{ data }` unchanged; additive change, existing `test/tasks.test.ts` unchanged and green.
- [pass] Layering and conventions: no `fastify` in store, no logic in routes, no `new Date()` outside the default
  clock, schema and `Task` interface updated together, no `console.log`. No protected/config files changed; no
  weakened tests or thresholds; no `.skip`/`.only`.
- [pass] Trace: `npm run factory:trace` shows guard blocks only for files/commands not in this diff (`test/x.test.ts`,
  `src/config.ts`, `rm -rf`, force push, etc.), consistent with guardrail self-tests; 0 failed edit checks; verify gate pass.
- [nit] `test/due-dates.test.ts:7-8`: the `DueTask` alias and its "before the build" comment are now redundant since
  `Task` has `dueDate`/`overdue`; could use `Task` directly. Non-blocking.
- [nit] `specs/README.md:13` still lists TASK-003 as `ready`; the orchestrator should update the status table when shipping.
- [note] `PATCH` with only `{ "overdue": true }` returns 400 (empty after strip), as documented in Design; acceptable.
