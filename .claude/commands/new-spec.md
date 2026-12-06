---
description: Turn a rough backlog idea into a ready spec in specs/ (uses the write-spec skill)
argument-hint: <one-line idea>
---

Use the **write-spec** skill to write a spec for: $ARGUMENTS

Ask no questions while writing: make reasonable assumptions and list them in the spec's
Non-functional section under "Assumptions".

Then one checkpoint: if `.claude/hooks/slack-ask.mjs` exists, run (Bash tool timeout 600000 ms)
`node .claude/hooks/slack-ask.mjs "Spec <TASK-ID> <title>: <ACs as a short numbered list>. Out: <out list>. Approve?"`.
- `APPROVED`: set nothing else; the spec stays `ready`.
- `DENIED: <reason>`: revise the spec with that reason and ask once more the same way.
- `TIMEOUT`, `NOT_CONFIGURED` or no such file: show the same summary in the session and ask there.
