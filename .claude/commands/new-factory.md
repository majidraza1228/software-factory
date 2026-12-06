---
description: Set up the Software Factory in a target git repo. Always asks which repo first.
argument-hint: [git repo URL] (optional; you will be asked if it is missing)
---

Install this Software Factory into a target repository, following `PLAYBOOK.md`. Target given: "$ARGUMENTS"

## Step 0: find the factory source
This command can run from any folder once it is installed globally (`~/.claude/commands/`).
The files to copy come from the software-factory repo, called FACTORY below:
- If the current folder contains `PLAYBOOK.md` and `.claude/agents/planner.md`, FACTORY is the current folder.
- Otherwise use `~/factory/software-factory` if it exists (run `git -C ~/factory/software-factory pull`).
- Otherwise clone `https://github.com/majidraza1228/software-factory` into `~/factory/software-factory`.
Read `PLAYBOOK.md` from FACTORY, and clone the target next to FACTORY (in `~/factory/`).

## Step 1: ask where to build (always first, before any other change)
Apart from locating FACTORY, do not copy, create or clone anything until the user has answered. Ask, in one message:

1. **Which git repository should the factory build in?** A URL such as
   `https://github.com/<owner>/<repo>`. If they want a new one, ask them to create it empty
   (no README, license or .gitignore) at https://github.com/new and paste the URL.
2. **What will it build?** One sentence, plus the stack if they have a preference.
3. **Default branch** (assume `main` if they don't say).

If `$ARGUMENTS` already holds a URL, still show it back and ask the user to confirm it is the right
repo before continuing. Never pick or invent a repo name, and never fall back to the current repo or to FACTORY itself.

## Step 2: confirm access and state
- `git ls-remote <url>` must succeed. If it fails, stop and tell the user what access is missing.
- Clone it next to FACTORY. Report whether it is **empty** or **existing** (has commits), and for an
  existing repo, what its single lint + types + tests command is (PLAYBOOK Day 0). If there is none,
  creating it is the first change.
- Repeat back: repo URL, empty or existing, default branch, stack, verify command. Wait for "yes".

## Step 3: copy and adapt the skeleton (PLAYBOOK "Day 1 morning")
Copy the files in the PLAYBOOK table from FACTORY and adapt commands, paths, protected files and quality configs
for the target's stack. Replace `db-migration` with the target's most repeated task. Then install
dependencies so `prepare` points git at `.githooks/`.

## Step 4: prove the gates (PLAYBOOK "Day 1 midday")
Run each blocked action from the PLAYBOOK against the copied hooks and record the result table.

## Step 5: land the factory
- **Empty repo:** one `factory:` commit on the default branch (an empty repo has no base for a PR).
- **Existing repo:** never push to its default branch. Push `factory/bootstrap` and open a PR.

## Step 6: first tickets
Ask the user for the first backlog item (or propose two or three), write specs with `/new-spec`, and
run `/ship-ticket` for each inside the target repo.

Report: target repo, branch or PR, gate results, and the specs written.
