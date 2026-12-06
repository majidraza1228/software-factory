---
description: Turn a rough backlog idea into a ready spec in specs/
argument-hint: <one-line idea>
---

Write a new spec for: $ARGUMENTS

1. Find the next free `TASK-NNN` id in `specs/`.
2. Copy `specs/_template.md` to `specs/TASK-NNN-<kebab-slug>.md` and fill every section.
   Acceptance criteria must be Given/When/Then and individually testable. Fill scope "Out".
3. Leave "Implementation plan" and "Review notes" as placeholders. Set `status: ready`.
4. Add the ticket to the table in `specs/README.md` and to `docs/backlog.md`.
5. Ask me about anything you had to assume.
