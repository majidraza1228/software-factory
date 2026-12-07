# test/: testing rules

Rules for any coding agent working in `test/` (Claude Code, GitHub Copilot, Codex, Cursor...).
The root `AGENTS.md` still applies. `test/CLAUDE.md` imports this file, so edit rules here only.

- Test through HTTP with `buildApp()` + `app.inject()`. Unit-test the store directly only for logic
  that is awkward to reach over HTTP.
- Name acceptance tests with the spec's AC id: `it("AC3: sorts newest first", ...)`. The reviewer
  and CI trace ACs by these names.
- Deterministic only: inject `new TaskStore(advancingClock())`, no `setTimeout`, no real network,
  no reliance on test order. Each test builds its own app in `beforeEach`.
- Assert exact shapes for public responses (`toEqual` on keys), not just `toMatchObject`.
- Never use `.skip`, `.only`, `.todo` or `xit`; the guard hook blocks them.
- Under strict lint, avoid `expect.any(...)` (unsafe any); compare keys or use type guards.
