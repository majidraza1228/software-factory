---
id: TASK-001
title: Filter, sort and paginate the task list
status: ready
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
_Filled in by the `planner` agent._

## Review notes
_Filled in by the `reviewer` agent._
