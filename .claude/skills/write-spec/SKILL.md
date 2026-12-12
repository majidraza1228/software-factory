---
name: write-spec
description: Turn a rough backlog idea or issue into an agent-readable spec with testable acceptance criteria. Use when someone describes a feature, bug, or ticket that has no spec yet.
allowed-tools: Read, Grep, Glob, Write, Edit
---

# Write a spec

Only create or edit files under `specs/`, `docs/`, and `docs/backlog.md`.

1. Read `specs/AGENTS.md`, `specs/_template.md`, and one finished spec (e.g. TASK-001) for tone.
2. Read the code the idea touches so criteria use real field and endpoint names.
3. Pick the next free `TASK-NNN`. Create `specs/TASK-NNN-<kebab-slug>.md` from the template.
4. Fill Problem, Scope (In **and** Out), Acceptance criteria, API changes, Non-functional.
   - Each AC is Given/When/Then and testable by `app.inject()` alone.
   - Include at least one validation/error AC and one backward-compatibility AC.
5. Leave Design, Implementation plan and Review notes as placeholders. Set `status: ready`.
6. Add the row to `specs/README.md` and the item to `docs/backlog.md`.
7. **Scaffold project docs** — always create the following two files under `docs/TASK-NNN/`:

   **`docs/TASK-NNN/architecture.md`** — start with:
   - A one-paragraph "System overview" describing what the project does and how the main pieces fit together
   - A Mermaid `flowchart TD` diagram showing the key components and their relationships (use real names from the spec's In/Out scope and API changes)
   - An "API reference" section listing every new endpoint with request/response shapes copied from the spec
   - A "Data flow" section with a step-by-step sequence (ASCII or Mermaid) of the happy-path interaction
   - A "Component responsibilities" section — one paragraph per new module/file named in the spec

   **`docs/TASK-NNN/developer-guide.md`** — start with:
   - **Why this project** — one section explaining the real-world problem it solves and what it proves to a reader (recruiter, senior engineer, or teammate)
   - **Technical capabilities** — a table: Capability | What it means in practice
   - **Technical concepts implemented** — numbered list; each concept gets a heading, one-paragraph explanation, and a pointer to the file/function that implements it
   - **Quick start** — `git clone` → install → env vars → run command
   - **Running tests** — the exact `pytest` or `npm test` command plus what a passing run looks like
   - **Adding a new X** — at least one "how to extend" section relevant to the spec (e.g. "Adding a new tool", "Adding a new domain", "Adding a new endpoint")
   - **Deployment** — Docker build + run; Cloud Run or equivalent deploy command
   - **Debugging** — a "Common issues" table: Symptom | Likely cause | Fix

   Leave both files with accurate headings and placeholder body text (`_To be filled after implementation._`) for sections that cannot be written until code exists. Use real names, endpoints, and tool names from the spec wherever possible — don't use generic filler.

8. List every assumption you made so a human can confirm before `/ship-ticket`.
