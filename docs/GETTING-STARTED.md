# Getting started: use the Software Factory from the CLI or the Claude app

This guide takes a developer from nothing to a merged, factory-built pull request in a **new repo**.
Pick one way of running Claude Code (**A: terminal CLI** or **B: Claude desktop app**); the factory
behaves the same in both, because it lives in files in the repo (`CLAUDE.md`, `.claude/`, hooks).

**Read this first.** Two kinds of commands appear below:
- Lines starting with `$` go in a **terminal** (macOS Terminal, iTerm, or the desktop app's terminal pane).
- Lines starting with `/` are typed **inside Claude** (in the CLI after you run `claude`, or in the
  desktop app's prompt box). Typing `/new-factory` in a plain terminal will not work.

---

## 0. Prerequisites (once per machine)

| You need | Check | Install |
| --- | --- | --- |
| Paid Claude plan (Pro, Max, Team or Enterprise) | you can open Claude Code | claude.com/pricing |
| git | `$ git --version` | Xcode Command Line Tools: `$ xcode-select --install` |
| Node.js 20+ (the factory's checks run with npm) | `$ node -v` and `$ which node` | `$ brew install node` (see conda note below) |
| GitHub CLI, signed in | `$ gh auth status` | `$ brew install gh && gh auth login` |

**conda / miniconda users:** if `which node` points inside `miniconda` or `anaconda`, run
`$ conda deactivate` first (repeat until `(base)` disappears), then install Node with Homebrew. Conda's
Node often fails with `dyld: Symbol not found: _sqlite3_changes64`. To stop conda activating in every
new terminal: `$ conda config --set auto_activate_base false`.

## 1. Get the factory (once per machine)

```bash
$ mkdir -p ~/factory && cd ~/factory
$ git clone https://github.com/majidraza1228/software-factory.git
$ cd software-factory && npm install
```

Make `/new-factory` available in every folder (Claude only loads commands from the repo it is opened
in and from `~/.claude/commands/`):

```bash
$ mkdir -p ~/.claude/commands
$ cp ~/factory/software-factory/.claude/commands/new-factory.md ~/.claude/commands/
$ ls ~/.claude/commands            # must list new-factory.md
```

Already cloned before? Update first: `$ cd ~/factory/software-factory && git pull`, then copy again.

## 2. Create the target repo

Create an **empty** repository at https://github.com/new (no README, license or .gitignore) and copy
its URL, for example `https://github.com/<you>/my-app`. An existing repo with code also works; the
factory then opens a `factory/bootstrap` PR instead of pushing to `main`.

---

## Path A: terminal CLI

**A1. Install the CLI (once)**
```bash
$ npm install -g @anthropic-ai/claude-code
$ claude --version
$ claude                      # sign in the first time, then type /exit
```

**A2. Install the factory into your repo**

There are two ways to call `/new-factory`:

*Shortcut — pass everything in one line (zero questions):*
```bash
$ cd ~/factory/software-factory
$ claude
/new-factory https://github.com/<you>/my-app  A FastAPI service that does X
```
When the argument has **both** a URL and a description, the command asks nothing. It infers the
branch, stack, and verify command itself. The project is cloned to `~/projects/my-app`.

*Standard — let it ask once:*
```bash
$ cd ~/factory/software-factory
$ claude
/new-factory
```
It asks **one question** (repo URL + what it should build). After you answer it proceeds without
further questions, cloning to `~/projects/my-app`.

Either way: it copies and adapts the factory files, proves the hooks block bad actions, commits to
`main` (empty repo) or opens a `factory/bootstrap` PR (existing repo), then proposes the first
2–3 tickets. Approve via Slack or the session. Type `/exit` when it reports done.

**What it figures out itself — you do not need to say:**
- Default branch (from `git ls-remote`)
- Stack: TypeScript/Node, Python/FastAPI, React, etc.
- Verify command: `npm run verify` or `make verify`
- First ticket proposals (from your one-sentence description)

**A3. Write the first spec**
```bash
$ cd ~/projects/my-app && npm install
$ claude
/new-spec "Users can sign up with email and password"
```
Open the new `specs/TASK-001-*.md`. Check the acceptance criteria and the "Out" list say what you
want; edit them if not. Type `/exit`.

**A4. Build it in its own worktree**
```bash
$ ls specs/                                      # e.g. TASK-001-email-signup.md
$ npm run factory:wt -- new TASK-001
$ cd ../my-app-worktrees/task-001
$ claude "/ship-ticket specs/TASK-001-email-signup.md"
```
Claude runs the stages as separate sub-agents: planner, test-writer (failing tests), builder (code
until `npm run verify` passes), reviewer (independent verdict), then opens a PR.

**A5. Inspect and merge**
```bash
$ npm run factory:trace                          # what the hooks saw and blocked (run in the worktree)
$ cat .factory/runs/latest-verify.log            # must show exit: 0
```
Open the PR on GitHub, check CI is green, read the spec's Review notes and the diff, and merge. Then
clean up: `$ cd ~/projects/my-app && git pull && npm run factory:wt -- remove TASK-001`.

---

## Path B: Claude desktop app (Code tab)

The desktop app includes Claude Code, so you do not need the CLI. You still need git, Node and `gh`
from step 0, because the factory's checks and hooks run with them.

**B1. Install and open the Code tab (once)**
Download the app (links on https://code.claude.com/docs/en/desktop-quickstart), sign in, and click **Code** at the top of the sidebar.

**B2. Install the factory into your repo**
1. Start a new session. In the row under the prompt box, choose the **Local** environment, then the
   folder control, **Open folder…**, and pick `~/factory/software-factory`.
2. In the prompt box, pass the URL and a description together to skip all questions:
   `/new-factory https://github.com/<you>/my-app  A FastAPI service that does X`
   (type `/` to see the command list; `new-factory` appears after step 1's copy).
3. It infers the branch, stack and verify command itself. When done it has pushed the factory to your
   repo and cloned it at `~/projects/my-app`. Type `/exit`.

**B3. Write the first spec**
Start a **new session** with **Open folder…** set to `~/projects/my-app` (a new session loads that
repo's `CLAUDE.md`, commands and hooks). Open the terminal pane (**Ctrl+`**) and run `$ npm install`.
Then type `/new-spec "Users can sign up with email and password"` in the prompt box and review the
spec it writes.

**B4. Build it**
In the terminal pane run `$ npm run factory:wt -- new TASK-001`. Start a **new session** whose folder
is `~/projects/my-app-worktrees/task-001`, and type `/ship-ticket specs/TASK-001-email-signup.md`.
Watch the sub-agents in the tasks pane and the edits in the diff view.

**B5. Inspect and merge**
In the terminal pane: `$ npm run factory:trace` and `$ cat .factory/runs/latest-verify.log`. Then
review and merge the PR on GitHub.

Permission modes: **Manual** asks before each edit or command (best for your first run),
**Accept edits** auto-applies file edits, **Plan** only proposes. The factory's hooks still block
protected-file edits, secrets and skipped tests in every mode.

**Cloud sessions (claude.ai/code):** the factory also works in a cloud session opened on your repo
once the factory is in it (step A2/B2 done): open the session on `my-app` and use `/new-spec` and
`/ship-ticket` the same way. Your personal `~/.claude/commands` is not available there, so run
`/new-factory` locally.

---

## Optional: approve from Slack and work remotely
The factory asks as little as possible and can send its few questions and permission prompts to
Slack, so you can approve from your phone. Setup takes about 10 minutes:
[docs/SLACK-APPROVALS.md](SLACK-APPROVALS.md).

## Everyday loop after setup

| Goal | Command (inside Claude, in the repo or worktree) |
| --- | --- |
| New feature or bug | `/new-spec "<one sentence>"` |
| Build one ticket | `$ npm run factory:wt -- new TASK-NNN`, then `/ship-ticket specs/TASK-NNN-*.md` in that worktree |
| Build several at once | `/parallel-tickets TASK-002 TASK-003` |
| Review a branch | `/review-pr` |
| See what the hooks did | `$ npm run factory:trace` |

Tip: in each repo's GitHub **Settings > General**, turn on **Automatically delete head branches**, so
stacked PRs retarget to `main` after each merge.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `Unknown command: /new-factory` | Typed in the terminal instead of inside Claude; or `~/.claude/commands/new-factory.md` is missing (redo step 1); or Claude was open before the copy (start a new session) |
| `cd: no such file or directory: ~/factory/software-factory` | The factory was never cloned; do step 1. Projects land in `~/projects/<repo>`, not `~/factory/<repo>` |
| `dyld: Symbol not found: _sqlite3_changes64` on `npm install` | conda's Node; `conda deactivate`, `brew install node`, retry |
| `warn: CPU lacks AVX support` | Harmless warning on older Intel Macs; reinstall Claude Code if it crashes |
| `git clone` asks for a password | `gh auth login`, then clone again |
| `/ship-ticket` stops: "you are on main" | Expected; create a worktree with `npm run factory:wt -- new TASK-NNN` and run it there |
| A hook says "Blocked: ..." | Working as intended; fix the code, not the gate. Humans change hooks and quality configs |
| `/ship-ticket` cannot push or open the PR | `gh auth status`; sign in with `gh auth login` |

A full worked example built exactly this way: [fde_tracking](https://github.com/majidraza1228/fde_tracking)
and its [step-by-step record](https://github.com/majidraza1228/fde_tracking/blob/main/docs/HOW-THE-FACTORY-BUILT-THIS.md).
