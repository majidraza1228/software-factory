---
name: db-migration
description: Add or change persistent storage schema safely (SQLite migrations behind the TaskStore interface). Use for any ticket that adds a column, table, index, or changes stored data.
allowed-tools: Read, Grep, Glob, Edit, Write, Bash(npm run verify), Bash(npx vitest run:*), Bash(git diff:*)
---

# Database migration

The app currently uses the in-memory `TaskStore`. When persistence lands (backlog TASK-004), every
storage change follows this procedure.

Rules:
- Migrations live in `src/db/migrations/NNNN_short_name.sql`, numbered, **append-only**. Never edit a
  migration that is on `main`; write a new one.
- Every migration must be safe on a non-empty database: add columns as nullable or with a default,
  backfill in the same migration, add `NOT NULL` only after the backfill.
- No destructive change (DROP COLUMN/TABLE, type narrowing) without a spec that says so explicitly.
- The `TaskStore` interface stays the contract. The in-memory and SQLite stores must pass the same
  shared test suite.

Steps:
1. Read the spec's Design section; confirm which fields and indexes change.
2. Write the next numbered migration file (up only; note the manual rollback SQL in a comment).
3. Update the Zod schema and `Task` type, then both store implementations.
4. Add a test that runs all migrations on an empty DB **and** on a DB seeded at the previous version.
5. Run `npm run verify`. Report: migration file name, rollback SQL, test names added.
