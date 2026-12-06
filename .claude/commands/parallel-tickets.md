---
description: Ship several ready specs at once, each in its own git worktree
argument-hint: TASK-002 TASK-003 ...
---

Ship these tickets in parallel: $ARGUMENTS

1. For each id, confirm `specs/<id>-*.md` exists with `status: ready`. Warn if two specs will edit the
   same files (likely merge conflict) and suggest an order.
2. For each id: `npm run factory:wt -- new <id>`. Never work on `main`.
3. Run `npm run factory:parallel -- $ARGUMENTS` (one headless `/ship-ticket` per worktree), or, inside
   this session, run each ticket's stages with sub-agents whose working directory is its worktree.
4. When all finish, show per ticket: PR link, verify result, reviewer verdict, and trace summary.
5. Remove finished worktrees with `npm run factory:wt -- remove <id>` once their PRs are merged.
