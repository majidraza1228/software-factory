---
id: TASK-001
title: Filter, sort and paginate the task list
status: in_progress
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
- [ ] AC1: Given tasks in several statuses, when I call `GET /tasks?status=todo`, then only `todo`
      tasks are returned. Multiple values are comma-separated: `status=todo,in_progress`.
- [ ] AC2: When I call `GET /tasks?q=report`, then only tasks whose title contains "report",
      case-insensitive, are returned.
- [ ] AC3: `sort` accepts `createdAt` (default, oldest first) or `-createdAt` (newest first), and
      `title` / `-title` (alphabetical, case-insensitive).
- [ ] AC4: `limit` (default 20, min 1, max 100) and `offset` (default 0, min 0) page the results
      after filtering and sorting.
- [ ] AC5: The response is `{ data: Task[], meta: { total, limit, offset } }`, where `total` is the
      count after filtering and before paging.
- [ ] AC6: Invalid values (unknown status, unknown sort, limit 0 or 101, negative offset,
      non-numeric limit) return 400 `{ error: "ValidationError", issues }`.
- [ ] AC7: Calling `GET /tasks` with no parameters still returns all tasks (up to 20) oldest first,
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
_Filled in by the `reviewer` agent._
