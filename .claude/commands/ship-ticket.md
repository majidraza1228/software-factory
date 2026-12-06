---
description: Run the full factory pipeline (plan, tests, implement, review, PR) on one spec
argument-hint: specs/TASK-NNN-slug.md
---

Ship the ticket in `$ARGUMENTS` through the software factory. Each stage runs in its own isolated
sub-agent; you are the orchestrator and do not write code yourself.

1. Confirm the spec exists and its status is `ready`. If not, stop and say why.
2. Create a branch `feat/<task-id-lowercase>-<slug>` from `main`.
3. Use the **planner** sub-agent on the spec. If it reports open questions, stop and show them.
4. Use the **test-writer** sub-agent. Confirm it reports failing tests for every AC.
5. Use the **implementer** sub-agent. It must finish with `npm run verify` passing.
6. Use the **reviewer** sub-agent. If the verdict is CHANGES REQUESTED, send the findings back to
   the **implementer**, then review again. At most 2 loops, then stop and report.
7. Commit with message `<TASK-ID>: <spec title>` and a body listing the ACs.
8. Push the branch and open a PR using `.github/pull_request_template.md`, linking the spec and
   pasting the reviewer's verdict.

Report: branch, PR link, verify result, reviewer verdict.
