---
id: TASK-003
title: Due dates and overdue flag
status: ready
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
- [ ] AC1: Given no `dueDate`, when I `POST /tasks`, then the task has `dueDate: null` and `overdue: false`.
- [ ] AC2: Given `dueDate: "2026-12-31"`, when I `POST /tasks`, then the task is returned with that `dueDate`.
- [ ] AC3: When I `PATCH /tasks/:id` with `{ "dueDate": "2027-01-15" }` the due date changes; with
      `{ "dueDate": null }` it is cleared to `null`. `dueDate` alone is a valid PATCH body.
- [ ] AC4: `overdue` is `true` only when `dueDate` is before today's UTC date (from the store's clock)
      **and** `status` is not `done`. Due today is not overdue. A `done` task is never overdue.
- [ ] AC5: Invalid `dueDate` values (`"2026-13-01"`, `"2026-02-30"`, `"31-12-2026"`, `"2026-12-31T10:00:00Z"`,
      `20261231`, `""`) return 400 `{ error: "ValidationError", issues }`.
- [ ] AC6: A client cannot set `overdue`: an `overdue` key in a POST or PATCH body is ignored.
- [ ] AC7: `GET /tasks/:id` and `GET /tasks` include `dueDate` and `overdue` on every task, computed at
      read time (a task becomes overdue when the clock passes its due date, with no write needed).

## API / interface changes
`Task` gains `dueDate: string | null` and `overdue: boolean`. Create/update accept optional `dueDate`.
Non-breaking and additive.

## Non-functional
- No new dependencies. Overdue is computed from the injected clock, never `new Date()` inline.

## Design
_Filled in by the `planner` agent (Design stage)._

## Implementation plan
_Filled in by the `planner` agent (Plan stage)._

## Review notes
_Filled in by the `reviewer` agent._
