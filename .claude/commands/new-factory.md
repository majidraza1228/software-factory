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
Read `PLAYBOOK.md` from FACTORY, and clone the target into `~/projects/` (create it if needed — `mkdir -p ~/projects`). Never clone inside `~/factory/` or the FACTORY directory itself.

## How to ask (minimum questions, remote-friendly)
- Ask only what you cannot find out yourself. Infer everything else and state it as an assumption.
- **Checkpoint rule:** whenever this command says CHECKPOINT, first run
  `node .claude/hooks/slack-ask.mjs "<one-paragraph summary + question>"` if that file exists, with the Bash tool timeout set to 600000 ms (it waits up to 9 minutes).
  `APPROVED` means go on; `DENIED: <reason>` means apply the reason and ask again once;
  `TIMEOUT` or `NOT_CONFIGURED` (or no such file) means ask the same question in the session.
- When the whole run finishes, or stops on a blocker, run
  `node .claude/hooks/slack-notify.mjs "<one-line outcome + link>"` if that file exists.

## Step 1: ask where to build (the only up-front question)
Apart from locating FACTORY, do not copy, create or clone anything until the user has answered.

If `$ARGUMENTS` holds a repo URL **and** a description of what to build, skip this question.
Otherwise ask once, in one message, for only the missing parts:
1. **Repo URL** (for example `https://github.com/<owner>/<repo>`). For a new project, ask them to
   create it empty at https://github.com/new and paste the URL.
2. **What it should build**, in one sentence.

Never pick or invent a repo name, and never fall back to the current repo or to FACTORY itself.
Do not ask for the branch, stack or verify command: infer them in Step 2.

## Step 2: check the repo and decide the rest yourself
- `git ls-remote <url>` must succeed; if not, stop and say what access is missing.
- Default branch: from `git ls-remote --symref <url> HEAD` (empty repo: `main`).
- Clone into `~/projects/<repo-name>`. **Empty repo:** pick the simplest stack that fits the one-sentence goal
  (static web UI: Vite + React + TypeScript; HTTP API: Fastify + TypeScript; keep FACTORY's Vitest,
  ESLint and coverage gates) and write it down as an assumption. **Existing repo:** detect the stack
  and its lint + types + tests command (PLAYBOOK Day 0); if none exists, creating it is the first change.
- **Empty repo:** continue without waiting; list your assumptions in the final report.
- **Existing repo with code:** CHECKPOINT once: "Install the factory in <repo> (stack X, verify
  command Y) as a factory/bootstrap PR?"

## Step 3: copy and adapt the skeleton (PLAYBOOK "Day 1 morning")
Copy the files in the PLAYBOOK table from FACTORY and adapt commands, paths, protected files and quality configs
for the target's stack. Rules go in `AGENTS.md` (root and nested), so Claude Code, GitHub Copilot and
Codex follow the same ones; each `CLAUDE.md` stays a thin `@AGENTS.md` import. Replace `db-migration` with the target's most repeated task. Then install
dependencies so `prepare` points git at `.githooks/`.

**SQLite fix (mandatory):** After copying `.claude/settings.json`, replace every `"node "` in the
`hooks` commands with the absolute path of the user's Node binary.
This prevents conda's SQLite-broken Node from being picked up by Claude Code's hook runner.
Run these two commands in the target repo (the second captures the actual path at install time):
```
NODE_BIN=$(node -e "process.stdout.write(process.execPath)")
sed -i '' "s|\"node \\\\\"|\"${NODE_BIN} \\\\\"|g" .claude/settings.json
```

## Step 4: prove the gates (PLAYBOOK "Day 1 midday")
Run each blocked action from the PLAYBOOK against the copied hooks and record the result table.

## Step 5: land the factory
- **Empty repo:** one `factory:` commit on the default branch (an empty repo has no base for a PR).
- **Existing repo:** never push to its default branch. Push `factory/bootstrap` and open a PR.

## Step 6: first tickets
Propose two or three first tickets from the one-sentence goal. CHECKPOINT once with the list
("Build these first: 1) ... 2) ... 3) ...?"). Then write the approved ones with `/new-spec` and run
`/ship-ticket` for each inside the target repo, without further questions unless a stage blocks.

If FACTORY has the Slack hooks installed (`.claude/hooks/slack-*.mjs`), they are copied with the other
hooks; tell the user to set the `FACTORY_SLACK_*` variables (`docs/SLACK-APPROVALS.md`).

Report: target repo, branch or PR, assumptions you made, gate results, specs written, PR links.
