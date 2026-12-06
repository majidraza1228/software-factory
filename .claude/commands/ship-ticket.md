---
description: Run one spec through Plan, Design, Build, Test and PR with isolated sub-agents
argument-hint: specs/TASK-NNN-slug.md
---

Ship the ticket in `$ARGUMENTS` through the software factory. Each stage runs in its own isolated
sub-agent; you are the orchestrator and do not write code yourself.

0. If you are on `main`, stop: run `npm run factory:wt -- new <TASK-ID>` and continue inside that
   worktree, so main is never touched and other tickets can run in parallel.
1. Confirm the spec exists and its status is `ready`. If not, stop and say why.
2. **Plan + Design**: use the **planner** sub-agent. If it reports open questions, ask them with
   `node .claude/hooks/slack-ask.mjs "<questions>"` when that file exists (Bash tool timeout 600000 ms; otherwise ask in the session),
   send the answers back to the planner, and continue.
3. **Test (red)**: use the **test-writer** sub-agent. Confirm every AC has a failing test, and save
   the red run with `npx vitest run > .factory/runs/red-tests.log` (don't commit red: the git
   pre-commit hook rejects failing tests by design).
4. **Build (green)**: use the **builder** sub-agent. It must finish with `npm run verify` passing.
5. **Review**: use the **reviewer** sub-agent. On CHANGES REQUESTED, send findings to the **builder**,
   then review again. At most 2 loops, then stop and report.
6. Confirm `.factory/runs/latest-verify.log` shows `exit: 0` from a run after the last code change
   (the Stop hook lets a second stop through without re-verifying, so check it). If not, run
   `npm run verify` and send failures back to the **builder**.
7. Commit `<TASK-ID>: <spec title>` (the git pre-commit hook runs secrets, lint, types, tests).
8. **PR**: push the branch and open a PR from `.github/pull_request_template.md`. Paste the reviewer
   verdict, the `npm run factory:trace` summary, and the last lines of `.factory/runs/latest-verify.log`.

9. Notify: if `.claude/hooks/slack-notify.mjs` exists, run
   `node .claude/hooks/slack-notify.mjs "<TASK-ID> PR ready for review: <PR link> (verdict: <verdict>)"`.
   Also notify (instead of waiting silently) when you stop on a blocker.

Ask the user nothing else: stages run without questions. Permission prompts go to Slack when the
Slack approval hook is installed (see `docs/SLACK-APPROVALS.md`).

Report: branch, PR link, verify result, reviewer verdict.
