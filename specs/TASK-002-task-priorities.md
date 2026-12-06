---
id: TASK-002
title: Task priorities
status: ready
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
- [ ] AC1: Given no `priority` in the body, when I `POST /tasks`, then the created task has `priority: "medium"`.
- [ ] AC2: Given `priority: "high"` in the body, when I `POST /tasks`, then the task is created with `priority: "high"`.
- [ ] AC3: When I `PATCH /tasks/:id` with `{ "priority": "low" }`, then the task's priority is `low`,
      `updatedAt` changes, and the other fields are unchanged. `{ "priority": ... }` alone is a valid PATCH body.
- [ ] AC4: When I `POST` or `PATCH` with a priority that is not `low`, `medium` or `high` (e.g. `"urgent"`,
      `"HIGH"`, `1`, `null`), then I get 400 `{ error: "ValidationError", issues }`.
- [ ] AC5: `GET /tasks/:id` and `GET /tasks` include `priority` on every task.

## API / interface changes
`Task` gains `priority: "low" | "medium" | "high"`. Create and update bodies accept optional `priority`.
Non-breaking: existing clients that omit it get `medium`.

## Non-functional
- No new dependencies. Priority values are case-sensitive lowercase.

## Design
_Filled in by the `planner` agent (Design stage)._

## Implementation plan
_Filled in by the `planner` agent (Plan stage)._

## Review notes
_Filled in by the `reviewer` agent._
