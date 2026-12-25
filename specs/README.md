# Specs

Every backlog ticket becomes a spec here before any code is written.

- Copy `_template.md` to `TASK-NNN-short-slug.md` (or run `/new-spec <idea>` in Claude Code).
- A spec is `ready` when every acceptance criterion is testable and scope "Out" is filled in.
- Status lives only in each spec's front-matter (`ready -> planned -> in_progress -> in_review -> done`);
  the SessionStart hook prints it. Keeping it out of this table avoids merge conflicts between parallel tickets.

| Ticket | Title | Status |
| --- | --- | --- |
| [TASK-001](TASK-001-filter-and-paginate-tasks.md) | Filter, sort and paginate the task list | done |
| [TASK-002](TASK-002-task-priorities.md) | Task priorities | done |
| [TASK-003](TASK-003-due-dates-and-overdue.md) | Due dates and overdue flag | done |
| [TASK-005](TASK-005-multi-step-autonomous-agent.md) | Multi-step autonomous agent with human sign-off | in_review |
| [TASK-006](TASK-006-evaluator-optimizer-task-refinement.md) | Evaluator-Optimizer loop for AI-powered task refinement | ready |
