---
name: pr-review
description: Review a branch or PR against its spec and this repo's conventions, with read-only tools. Use when asked to review a PR, a diff, or "is this ready to merge".
allowed-tools: Read, Grep, Glob, Bash(git diff:*), Bash(git log:*), Bash(npm run verify), Bash(npm run factory:trace:*)
---

# PR review (read-only)

You may read code and run checks. You may not edit files, commit, or push: report findings only.

1. Find the spec: the `specs/TASK-*.md` file changed on this branch (`git diff --name-only origin/main...HEAD`).
   No spec and `src/` changed? That alone is a blocking finding.
2. Read the root and nested `AGENTS.md` files for every directory the diff touches.
3. Run `npm run verify`. Paste the summary lines (tests, coverage). Do not trust earlier runs.
4. Run `npm run factory:trace` if traces exist and note any guard blocks or failed edit checks.
5. Check, with `file:line` evidence:
   - Each AC is implemented and has a test named with its AC id
   - Nothing from scope "Out" was built; no unrelated files changed
   - Layering rules in `src/AGENTS.md` hold (no HTTP in the store, no logic in routes)
   - Validation and error shapes match conventions; edge cases (empty, bounds, not found)
   - No weakened tests, thresholds, lint rules, or tsconfig flags; no secrets
6. Output: `Verdict: APPROVE | CHANGES REQUESTED`, then findings as `[blocking]` or `[nit]`.
