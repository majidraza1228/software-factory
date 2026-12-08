# specs/: how to write and update specs

Rules for any coding agent working in `specs/` (Claude Code, GitHub Copilot, Codex, Cursor...).
The root `AGENTS.md` still applies. `specs/CLAUDE.md` imports this file, so edit rules here only.

- One file per ticket: `TASK-NNN-kebab-slug.md`, copied from `_template.md`. Keep front-matter valid.
- Acceptance criteria are Given/When/Then, numbered `AC1..ACn`, and each one must be checkable by an
  automated test. If it cannot be tested, rewrite it or move it to Non-functional.
- Scope "Out" is mandatory. It is what stops agents from gold-plating.
- Stage ownership: humans or `/new-spec` write Problem..Non-functional; `planner` writes Design and
  Implementation plan; `builder` ticks AC boxes; `reviewer` writes Review notes. Don't edit another
  stage's section.
- Status flow: `ready -> planned -> in_progress -> in_review -> done`. Status lives only in front-matter.
