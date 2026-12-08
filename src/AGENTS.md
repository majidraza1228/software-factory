# src/: application code rules

Rules for any coding agent working in `src/` (Claude Code, GitHub Copilot, Codex, Cursor...).
The root `AGENTS.md` still applies. `src/CLAUDE.md` imports this file, so edit rules here only.

- Layering: `schema.ts` (Zod + types) -> `store.ts` (pure data logic, no HTTP) -> `routes.ts` (HTTP only).
  Never import `fastify` in `store.ts`; never put filtering or sorting logic in `routes.ts`.
- New fields go into the Zod schema **and** the `Task` interface in the same edit; types follow schemas.
- Query params arrive as strings: parse them with Zod (`z.coerce` or `.transform`) in `schema.ts`.
- Stores take an injectable clock (`now: () => Date`). Never call `new Date()` elsewhere in `src/`.
- Return `undefined` from the store for "not found"; routes turn it into 404 via `notFound(reply)`.
- Keep handlers synchronous unless they actually await something (lint enforces `require-await`).
