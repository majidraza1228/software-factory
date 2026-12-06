---
id: TASK-001
title: Filter, sort and paginate the task list
status: in_review
owner: majidraza1228
---

# TASK-001: Filter, sort and paginate the task list

## Problem
`GET /tasks` returns every task in one response, in creation order only. Clients with more than a
handful of tasks cannot show "my open work", cannot see newest first, and will eventually pull
unbounded payloads. We need server-side filtering, sorting and pagination before the list grows.

## Scope
- In: query parameters on `GET /tasks` for status filter, title search, sort, and limit/offset paging;
  a `meta` block in the response.
- Out: cursor-based pagination, full-text search, filtering on dates, persistence changes,
  any change to other endpoints.

## Acceptance criteria
- [x] AC1: Given tasks in several statuses, when I call `GET /tasks?status=todo`, then only `todo`
      tasks are returned. Multiple values are comma-separated: `status=todo,in_progress`.
- [x] AC2: When I call `GET /tasks?q=report`, then only tasks whose title contains "report",
      case-insensitive, are returned.
- [x] AC3: `sort` accepts `createdAt` (default, oldest first) or `-createdAt` (newest first), and
      `title` / `-title` (alphabetical, case-insensitive).
- [x] AC4: `limit` (default 20, min 1, max 100) and `offset` (default 0, min 0) page the results
      after filtering and sorting.
- [x] AC5: The response is `{ data: Task[], meta: { total, limit, offset } }`, where `total` is the
      count after filtering and before paging.
- [x] AC6: Invalid values (unknown status, unknown sort, limit 0 or 101, negative offset,
      non-numeric limit) return 400 `{ error: "ValidationError", issues }`.
- [x] AC7: Calling `GET /tasks` with no parameters still returns all tasks (up to 20) oldest first,
      so existing clients keep working.

## API / interface changes
`GET /tasks?status=todo,in_progress&q=report&sort=-createdAt&limit=10&offset=0`

```json
{ "data": [ { "id": "...", "title": "...", "status": "todo", "...": "..." } ],
  "meta": { "total": 42, "limit": 10, "offset": 0 } }
```
Non-breaking: `data` keeps its shape; `meta` is additive. Default page size is now 20.

## Non-functional
- No new runtime dependencies (Zod already covers query validation).
- Filtering stays O(n) over the in-memory store; acceptable at this stage.

## Implementation plan

**Files**
- `src/tasks/schema.ts`: add `listTasksQuery` Zod schema (status, q, sort, limit, offset) and its `ListTasksQuery` type; single source of truth for query shape and defaults.
- `src/tasks/store.ts`: add `query(opts: ListTasksQuery): { data: Task[]; total: number }` doing filter -> sort -> slice; keep `list()` unchanged.
- `src/tasks/routes.ts`: `GET /tasks` validates `request.query` with `safeParse`, returns `{ data, meta: { total, limit, offset } }` or 400 via the existing `validationError` helper.
- `test/tasks.test.ts`: new tests in the existing `describe("GET /tasks")` block, using a store with an injected clock so `createdAt` is deterministic.

**Steps**
1. In `schema.ts`, define `taskSort = z.enum(["createdAt", "-createdAt", "title", "-title"])`.
2. In `schema.ts`, define `listTasksQuery` as a plain (non-strict) `z.object` so unknown query keys are ignored (keeps existing clients safe). Fields:
   - `status`: `z.string().optional()` transformed by splitting on `,`, trimming, dropping empty parts, then piped into `z.array(taskStatus).min(1)`; result `TaskStatus[] | undefined`. An unknown value (e.g. `status=todo,bogus`) must fail with an issue.
   - `q`: `z.string().optional()`; an empty string is treated as "no filter".
   - `sort`: `taskSort.default("createdAt")`.
   - `limit`: `z.coerce.number().int().min(1).max(100).default(20)`.
   - `offset`: `z.coerce.number().int().min(0).default(0)`.
   Export `type ListTasksQuery = z.infer<typeof listTasksQuery>` (output type, defaults applied).
3. In `store.ts`, add `query(opts)`:
   - start from `this.list()` (already oldest-first by `createdAt`);
   - if `opts.status` is set, keep tasks whose status is in the set;
   - if `opts.q` is non-empty, keep tasks where `title.toLowerCase().includes(q.toLowerCase())`;
   - sort: `createdAt` = as-is; `-createdAt` = compare `b.createdAt` vs `a.createdAt`; `title` = `a.title.toLowerCase().localeCompare(b.title.toLowerCase())`; `-title` = reverse. Use stable `Array.prototype.sort` on a copy;
   - `total = filtered.length`; `data = sorted.slice(offset, offset + limit)`.
4. In `routes.ts`, replace the `GET /tasks` handler: `const parsed = listTasksQuery.safeParse(request.query)`; on failure `return validationError(reply, parsed.error)`; on success call `store.query(parsed.data)` and return `{ data, meta: { total, limit: parsed.data.limit, offset: parsed.data.offset } }`.
5. Add tests (see Test map), using `buildApp({ store: new TaskStore(clock) })` with a clock that advances 1 s per call so ordering is deterministic.
6. Run `npm run verify` (lint, typecheck, coverage gates 90/90/85/90).

**Test map**
- AC1: `GET /tasks > filters by a single status`; `GET /tasks > filters by comma-separated statuses`
- AC2: `GET /tasks > filters by case-insensitive title substring (q)`
- AC3: `GET /tasks > sorts by -createdAt (newest first)`; `GET /tasks > sorts by title and -title case-insensitively`; default `createdAt` covered by AC7 test
- AC4: `GET /tasks > pages with limit and offset after filtering and sorting`; `GET /tasks > defaults limit to 20 and offset to 0`; `GET /tasks > accepts limit=100 and limit=1 boundaries`
- AC5: `GET /tasks > returns meta.total as the filtered count before paging`
- AC6: `GET /tasks > rejects invalid query values` (`it.each` over `status=bogus`, `status=todo,bogus`, `sort=priority`, `limit=0`, `limit=101`, `offset=-1`, `limit=abc`; each expects 400 and body matching `{ error: "ValidationError", issues: expect.any(Array) }`)
- AC7: existing `GET /tasks > lists tasks in creation order` kept, plus `GET /tasks > with no params returns the first 20 oldest-first and meta { total, limit: 20, offset: 0 }` (create 25 tasks)

**Risks**
- Backward compat: default page size drops from "all" to 20; this is intentional per spec, but the existing creation-order test must keep passing and `data` shape must not change.
- `createdAt` ties: tasks created in the same millisecond have equal `createdAt`; tests must inject an advancing clock rather than rely on real time, or sort assertions will be flaky.
- `z.coerce.number()` pitfalls: `Number("")` is `0` (fails min 1, fine) but `Number(" ")` / `limit=` must also reject; `limit=1.5` must fail via `.int()`; `limit=abc` gives `NaN`, which Zod rejects. Check that `limit=` (empty) returns 400 rather than silently defaulting.
- Repeated keys (`?status=todo&status=done`) make Fastify give an array; the `z.string()` base will reject it with 400. Acceptable (spec only defines comma form), but do not crash.
- `exactOptionalPropertyTypes`: when passing `status`/`q` through to the store, don't spread `undefined` into a type that disallows it; type `query()` against `ListTasksQuery` directly.
- Title sort: use `toLowerCase()` + `localeCompare` consistently so "apple" < "Banana"; sort a copy, never mutate store internals.
- Do not apply paging before computing `total`; `offset` beyond `total` must return `data: []` with 200, not an error.
- No new dependencies; no changes to other endpoints.

## Review notes
**Verdict:** APPROVE

Reviewed `git diff main` (commit 7c0a345 plus the uncommitted implementation). I ran `npm run verify` myself: lint and typecheck pass, 48/48 tests pass, and coverage is 100% statements, branches, functions and lines.

Findings:
- PASS AC1: `src/tasks/schema.ts:35-44` splits, trims and drops empty parts, then pipes into `z.array(taskStatus).min(1)`. `src/tasks/store.ts:42-45` filters with a Set. Tests: `test/tasks.test.ts` "AC1: filters by a single status" and "AC1: filters by comma-separated statuses".
- PASS AC2: `store.ts:46-49` matches lowercase substrings, and an empty `q` means no filter. Tests: "AC2: filters by case-insensitive title substring (q)" and "AC2: treats an empty q as no filter".
- PASS AC3: `schema.ts:30`, and the `comparators` map in `store.ts:4-12`. The `createdAt` sort keeps the `list()` order. The other sorts are stable and run on a copy, so the store is not changed. Tests: "AC3: sorts by -createdAt", "AC3: sorts by explicit createdAt", "AC3: sorts by title and -title case-insensitively". The title tests check that "apple" < "banana" < "Banana split" < "Cherry".
- PASS AC4: `schema.ts:47-48` sets the defaults and bounds. `store.ts:52` pages after filtering and sorting. Tests: "AC4: pages with limit and offset after filtering and sorting", "AC4: defaults limit to 20 and offset to 0", "AC4: accepts limit=100 and limit=1 boundaries", "AC4: returns an empty page when offset is beyond total" (200 with `data: []`).
- PASS AC5: `routes.ts:19-25` returns `{ data, meta: { total, limit, offset } }`. `total` is the filtered length before paging. The test "AC5: returns meta.total as the filtered count before paging" also checks the top-level keys and the Task key set.
- PASS AC6: errors go through the existing `validationError` helper, so the error shape matches the convention. The test "AC6: rejects invalid query values" uses `it.each` over 9 cases and covers every case the spec lists, plus `limit=` and `limit=1.5`. I also probed by hand: repeated keys (`status=a&status=b`, `q=a&q=b`), `status=`, `sort=`, `limit=%20` and `offset=1e400` all return 400 with the right shape and nothing crashes.
- PASS AC7: the existing test "lists tasks in creation order" is unchanged. The new tests "AC7: with no params returns the first 20 oldest-first..." and "AC7: ignores unknown query parameters" show the schema ignores unknown keys. The backward-compatibility claim holds: `data` keeps its shape and `meta` is only added beside it.
- PASS Scope: only `src/tasks/{schema,store,routes}.ts`, `test/tasks.test.ts` and this spec changed. No other endpoints changed, and no cursor paging, date filters, full-text search or persistence changes were added. There are no new dependencies, and `list()` is unchanged.
- PASS No weakening: there are no changes to tsconfig, the eslint or vitest config, coverage thresholds or `package.json`. The `GET /tasks` `beforeEach` now uses an injected advancing clock. That makes the ordering deterministic and does not weaken any assertion.
- Non-blocking (optional follow-up, not required for this ticket): `z.coerce.number()` accepts some loose numeric forms. `offset=` and `offset=%20` quietly become 0 and return 200, while `limit=` returns 400 only because 0 is below the minimum. `limit=0x10` and `limit=1e2` are accepted as 16 and 100. The spec allows this, but a stricter `z.string().regex(/^\d+$/)` step before coercion would make the query surface tighter.
- Non-blocking: `status=` (empty) returns 400 rather than meaning "no filter", while `q=` does mean no filter. This is consistent with the plan, but the API docs could mention it.
