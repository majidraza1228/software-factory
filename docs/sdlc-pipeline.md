# The AI SDLC pipeline

One repeatable workflow from backlog idea to a PR a human can trust.

```
 idea ─▶ SPEC ─▶ PLAN ─▶ DESIGN ─▶ TEST (red) ─▶ BUILD (green) ─▶ REVIEW ─▶ PR ─▶ human merge
          │       └─ planner ──┘     test-writer     builder          reviewer   /ship-ticket
          write-spec skill
 gates:   guard hook on every tool call · lint+tsc after every edit · verify before stop
          git pre-commit (secrets, lint, types, tests) · CI (same verify + spec approved)
 trace:   .factory/traces/<day>/<session>.jsonl · .factory/runs/latest-verify.log
```

| Stage | Input | Agent / tool | Exit criteria (deterministic where possible) |
| --- | --- | --- | --- |
| Spec | backlog idea | `/new-spec` -> `write-spec` skill | template filled, ACs Given/When/Then, scope Out set, `status: ready` |
| Plan | ready spec | `planner` (read-only + edit spec) | files, ordered steps, AC-to-test map, risks |
| Design | plan | `planner` | API contract, types, validation, rejected alternative |
| Test | design | `test-writer` (writes `test/` only) | every AC has a named test; new tests fail for the right reason |
| Build | red tests | `builder` (writes `src/` only) | `npm run verify` passes; edit hooks clean |
| Review | diff + spec | `reviewer` (fresh context, edits Review notes only) | `Verdict: APPROVE` with file:line evidence |
| PR | approved branch | `/ship-ticket` | pre-commit passes; CI green; PR shows verdict, trace, verify log |

## Where ad-hoc prompting breaks down (and what replaces it)

| Ad-hoc symptom | Root cause | Factory fix |
| --- | --- | --- |
| Re-pasting the same context every session | no persistent memory | root + nested `CLAUDE.md`, SessionStart hook |
| "Done!" but tests fail or were never run | the model judges its own success | Stop hook runs `verify`; can't end the turn red |
| Tests quietly edited or skipped to go green | no separation of duties | test-writer and builder are different agents; guard blocks `.skip`/config edits |
| Scope creep and gold-plating | vague asks | spec with explicit scope Out and numbered ACs |
| One long chat mixes exploring, coding and reviewing | context pollution | stage sub-agents with fresh context and scoped tools |
| Two tasks at once corrupt the working tree | shared checkout | one git worktree and branch per ticket |
| Reviewer has to reconstruct what happened | no audit trail | JSONL traces + saved verify logs, pasted into the PR |
| Secrets pasted into code or shell | nothing checks | guard hook, pre-commit scan, CI scan |
