---
description: Run one spec through Plan, Design, Build, Test and PR with isolated sub-agents
argument-hint: specs/TASK-NNN-slug.md
---

Ship the ticket in `$ARGUMENTS` through the software factory. Each stage runs in its own isolated
sub-agent; you are the orchestrator and do not write code yourself.

0. If you are on `main`, stop: run `npm run factory:wt -- new <TASK-ID>` and continue inside that
   worktree, so main is never touched and other tickets can run in parallel.
1. Confirm the spec exists and its status is `ready`. If not, stop and say why.
2. **Plan + Design**: use the **planner** sub-agent. If it reports open questions, stop and show them.
3. **Test (red)**: use the **test-writer** sub-agent. Confirm every AC has a failing test, and save
   the red run with `npx vitest run > .factory/runs/red-tests.log` (don't commit red: the git
   pre-commit hook rejects failing tests by design).
4. **Build (green)**: use the **builder** sub-agent. It must finish with `npm run verify` passing.
5. **Review**: use the **reviewer** sub-agent. On CHANGES REQUESTED, send findings to the **builder**,
   then review again. At most 2 loops, then stop and report.
6. Commit `<TASK-ID>: <spec title>` (the git pre-commit hook runs secrets, lint, types, tests).
7. **PR**: push the branch and open a PR from `.github/pull_request_template.md`. Paste the reviewer
   verdict, the `npm run factory:trace` summary, and the last lines of `.factory/runs/latest-verify.log`.

Report: branch, PR link, verify result, reviewer verdict.
