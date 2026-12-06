# Remote approvals and notifications in Slack

With this enabled, the factory asks you as little as possible, and when it does need you it posts in
Slack and waits for your reply there. You can start a run, leave your desk, and approve from your phone.

| Moment | What you get in Slack | How you answer |
| --- | --- | --- |
| Claude needs permission for a command (for example `gh pr create`) | `:lock: Approval needed` with the exact command | reply `approve` or `deny <reason>` in the thread |
| A factory checkpoint (spec ready, first tickets, install into an existing repo, planner questions) | `:raising_hand: Factory checkpoint` with a short summary | reply `approve` or `deny <what to change>` |
| Claude is idle or waiting for input | `:bell:` message | open the session (or answer the pending checkpoint) |
| A ticket's PR is ready, or a run stopped on a blocker | one-line outcome with the PR link | review and merge on GitHub |

No answer in time (15 minutes for permissions, 9 for checkpoints)? It falls back to asking in the
session, so nothing is approved by silence. Only replies from **your** Slack member id count.

## What asks you, and what does not
- `/new-factory` asks one question up front: the repo URL and one sentence on what to build (skipped
  when you pass both). It infers the branch and stack itself. Checkpoints: only "install into an
  existing repo with code?" and "build these first tickets?".
- `/new-spec` writes the spec without questions, then one checkpoint: approve the acceptance criteria.
- `/ship-ticket` runs planner, tests, build and review without questions. It only asks if the
  planner has open questions, and notifies you when the PR is ready.
- Routine commands are pre-approved in `.claude/settings.json` (lint, tests, verify, git status/diff/
  commit, `git push -u origin feat/...`, npm install). Opening a PR and anything unusual still asks.
- The guard hooks run **before** any approval: protected files, secrets, force push, push to main and
  `rm -rf` stay blocked even if someone replies `approve`.

## Setup (about 10 minutes, once)

**1. Create a Slack app** at https://api.slack.com/apps: **Create New App** > **From scratch**, pick
your workspace. Under **OAuth & Permissions** > **Bot Token Scopes**, add `chat:write`,
`channels:history` (and `groups:history` for a private channel). Click **Install to Workspace** and
copy the **Bot User OAuth Token** (starts with `xoxb-`).

**2. Pick a channel** (for example `#factory`), type `/invite @<your app name>` in it, then open the
channel name > **About** and copy the **Channel ID** (starts with `C`, or `G` for older private ones).

**3. Find your member id**: click your profile picture > **Profile** > **⋮** > **Copy member ID** (starts with `U`).

**4. Add the variables to your shell profile** (`~/.zshrc` on macOS), never to a committed file:
```bash
export FACTORY_SLACK_BOT_TOKEN="xoxb-..."     # from step 1
export FACTORY_SLACK_CHANNEL="C0123456789"    # from step 2
export FACTORY_SLACK_APPROVER="U0123456789"   # from step 3
# optional: export FACTORY_SLACK_TIMEOUT_SEC=900
```
Then `source ~/.zshrc` (or open a new terminal).

**5. Install the hooks (a person does this; the factory blocks agents from changing hooks and settings):**
Get the kit (4 hook files, `settings-snippet.json`, `install.mjs`) and run its installer from the repo root:
```bash
cd ~/factory/software-factory               # or any repo that has the factory
node /path/to/slack-approvals/install.mjs   # copies slack*.mjs into .claude/hooks, merges settings
npm run verify                              # the hooks folder is outside lint, tests still pass
git add .claude && git commit -m "factory: enable Slack approvals" && git push
```
Once it is committed in software-factory, `/new-factory` copies it into every new repo with the other hooks.

**6. Test it:**
```bash
node .claude/hooks/slack-ask.mjs "Test from the factory: reply approve"
```
Reply `approve` in the Slack thread; the command prints `APPROVED`.

**7. Run Claude with fewer local prompts:** `claude --permission-mode acceptEdits` (file edits are
auto-accepted; the hooks still check every edit). Permission prompts for commands go to Slack. In the
desktop app, choose **Accept edits** in the permission-mode control.

## Working remotely: things to know
- Claude runs on your computer, so keep it awake while a run is going (macOS: `caffeinate -i claude ...`).
- Answer in the **thread** of the message. A reply in the channel itself is ignored.
- Words that count: `approve`, `yes`, `ok`, `lgtm`, `go`, ✅ / `deny`, `no`, `reject`, `stop`, ❌ (anything after `deny` is passed to Claude as the reason).
- Notify-only setup: set just `FACTORY_SLACK_WEBHOOK_URL` (an incoming webhook) to get messages
  without approvals.
- Every Slack approval, denial and timeout is written to the hook trace (`npm run factory:trace`).
