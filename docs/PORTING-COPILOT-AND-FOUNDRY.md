# Running the Software Factory on GitHub Copilot or Microsoft Foundry

A design and guidance document. It explains what it takes to run this repository's factory (specs,
persistent context, isolated stage agents, deterministic gates, human approvals) on **GitHub
Copilot** or on **Microsoft Foundry** (formerly Azure AI Foundry) instead of Claude Code. It contains
no code changes; the snippets show shape, not finished files.

> Checked against vendor docs on 2026-12-07. Both platforms ship monthly and several features below
> are in preview. Re-check the linked pages before you build, and pin versions when you do.

---

## 1. What has to survive the port

The factory is not "Claude Code". It is five properties. Any platform that keeps all five runs the
same factory; any platform that drops one gives you back ad-hoc prompting.

| # | Property | Where it lives today |
| --- | --- | --- |
| P1 | **No spec, no code.** Work starts from `specs/TASK-NNN-*.md` with testable ACs and a status field | `specs/`, `specs/_template.md`, `write-spec` skill, CI `spec-check` job |
| P2 | **Persistent project context** that every session and every agent loads | root and nested `CLAUDE.md`, `SessionStart` hook (`session-context.mjs`) |
| P3 | **Separation of duties.** Planner, test-writer, builder, reviewer are separate agents with separate tools and a fresh context each | `.claude/agents/*.md`, `/ship-ticket` orchestrator |
| P4 | **Deterministic gates the model cannot talk its way past** | `guard.mjs` (PreToolUse), `check-edit.mjs` (PostToolUse), `verify-on-stop.mjs` (Stop), `.githooks/`, CI |
| P5 | **Human in the loop only where it matters,** reachable remotely, plus an audit trail | Slack hooks (`PermissionRequest`, `Notification`, `slack-ask`), `trace.mjs`, `.factory/runs/` |

Two of these are already platform-neutral and need **no port at all**:

- `npm run verify`, `.githooks/pre-commit`, `.githooks/commit-msg`, and `.github/workflows/ci.yml`
  (including the "spec must carry `**Verdict:** APPROVE`" check). They run on git and GitHub, not on
  an agent. **These are your real safety net on every platform.**
- The spec format and lifecycle (`draft → ready → planned → in_progress → in_review → done`). It is
  plain markdown that any model can read and edit.

Everything else needs an equivalent.

---

## 2. Choosing a platform

| You want | Pick | Why |
| --- | --- | --- |
| Assign a GitHub issue and get a PR, no local machine | **Copilot cloud agent** (the renamed "coding agent") | Runs in GitHub Actions, reads `CLAUDE.md` and `.claude/skills/` natively, has hooks with a stop gate |
| Interactive work in the editor with the same gates | **Copilot in VS Code agent mode** or **Copilot CLI** | Supports sub-agents and handoffs, which the cloud agent does not |
| Factory as a governed, auditable service in Azure (RBAC, private network, OpenTelemetry, evals) | **Microsoft Foundry Agent Service + Agent Framework workflows** | Deterministic orchestration in code, approval gates on tools, enterprise identity |
| Keep Claude Code exactly as is, but bill and govern through Azure | **Claude Code on Foundry** (section 5.0) | Four env vars. Zero changes to the factory |

A sensible path for most teams: start with **5.0** (no port), then add **Copilot cloud agent** for
issue-to-PR work, and only build the **Foundry workflow** when you need the factory as a hosted
service.

---

## 3. Piece-by-piece mapping

| Factory piece (Claude Code) | GitHub Copilot equivalent | Microsoft Foundry equivalent |
| --- | --- | --- |
| Root `CLAUDE.md` | Read as-is by cloud agent, code review and CLI. Add `.github/copilot-instructions.md` (or `AGENTS.md`) so **VS Code Chat** sees it too | Agent `instructions` on every agent version; or a shared "context" string loaded from the repo at run start |
| Nested `src/ test/ specs/` `CLAUDE.md` | `.github/instructions/src.instructions.md` etc. with `applyTo: "src/**"` | Prepend the matching file to the stage prompt in the workflow step (deterministic, no inference) |
| `SessionStart` hook (branch, specs, worktrees) | `sessionStart` hook in `.github/hooks/*.json` | First workflow executor computes state and passes it as input to every agent |
| Sub-agents `planner / test-writer / builder / reviewer` with `tools:` and `model:` | **Custom agents** `.github/agents/<name>.agent.md` with `tools:`, `model:`, `mcp-servers:` | One **prompt agent** (or hosted agent) per stage, each with its own model deployment and tool set |
| `/ship-ticket` orchestrator | VS Code/CLI: an orchestrator custom agent with the `agent` tool and `handoffs`. Cloud agent: **no sub-agents** (see gaps), so use one run per stage or a single run with stage checkpoints | **Agent Framework workflow** (code) or **Foundry workflow** (YAML / visual, preview): sequential executors with a review loop |
| `/parallel-tickets` + `scripts/factory/worktree.mjs` | Assign N issues to Copilot: each run is its own Actions VM and branch, so isolation is free | Fan-out workflow, one run per ticket, each with its own sandbox (hosted agents give a sandbox per session) |
| Skills (`write-spec`, `pr-review`, `db-migration`) | **Agent skills**: Copilot reads `.claude/skills/<name>/SKILL.md` directly (also `.github/skills/`) | Foundry **Skills** catalog (preview) or Agent Framework harness skills; or keep them as prompt text |
| Slash commands (`/new-spec`, `/review-pr`) | **Prompt files** `.github/prompts/*.prompt.md` (IDE only, not cloud agent) | Workflow entry points / API routes |
| `guard.mjs` (PreToolUse: protected files, secrets, `.skip`, force push, `rm -rf`, env dumps) | `preToolUse` hook. Non-zero exit or `permissionDecision: "deny"` blocks the call | No shell hook. Put the gate **inside the tool**: expose shell and file writes only through your own function tools or MCP server that runs the same checks, plus Agent Framework middleware |
| `check-edit.mjs` (lint + tsc after each edit, fed back) | `postToolUse` hook returning `additionalContext` (it can inform, **not block**) | Run lint/tsc inside the edit tool and return failures as the tool result |
| `verify-on-stop.mjs` (cannot finish red) | `agentStop` hook with `decision: "block"` and `reason` (forces another turn) | A deterministic workflow step after the builder: run `npm run verify` in the sandbox; on failure loop back to the builder, max N times |
| `.claude/settings.json` permissions allow/deny | Custom agent `tools:` lists, cloud agent **firewall** allow-list, Actions `permissions:` | `allowed_tools` on MCP tools, `require_approval`, Azure RBAC on the agent identity |
| Slack `PermissionRequest` approvals | Cloud agent: `permissionRequest` **has no effect**; the human gate is PR review and workflow-run approval. CLI: `permissionRequest` hook works, so the Slack scripts can be adapted | MCP `require_approval: "always"` returns `mcp_approval_request`; workflow **human-in-the-loop** (`ctx.request_info`) pauses for an answer. Wire either to Slack or Teams |
| `slack-notify` / `Notification` hook | Cloud agent posts progress on the PR itself; use GitHub notifications or a Slack GitHub app | Workflow step that posts to Slack/Teams; Foundry can also publish agents to Teams |
| `trace.mjs` + `npm run factory:trace` | Cloud agent session logs on the PR + a `postToolUse` hook that appends JSONL to an artifact | OpenTelemetry tracing in Foundry (GA for hosted agents was announced for mid-2026), Application Insights |
| `.githooks/`, `npm run verify`, CI `spec-check` | **Unchanged.** Add a ruleset requiring CI to pass | **Unchanged.** The workflow pushes a branch and opens a PR; CI is still the final gate |
| `CODEOWNERS` / protected paths | Add `CODEOWNERS` for `.github/hooks/`, `.github/agents/`, `.claude/`, workflows; require Code Owner review | Same in GitHub. In Azure, the agent identity gets no write rights outside its sandbox |

---

## 4. GitHub Copilot: step-by-step

### 4.1 Prerequisites
- Copilot Pro+, Business or Enterprise with **Copilot cloud agent** enabled for the repo (org policy).
- Repo admin rights to add rulesets, CODEOWNERS and `copilot-setup-steps.yml`.
- Agent files, hooks and setup steps must be on the **default branch** to take effect for cloud agent.

### 4.2 Context (P2)
1. Keep `CLAUDE.md` and the nested ones. Cloud agent, Copilot code review and Copilot CLI all read
   `CLAUDE.md`. VS Code Chat reads only `AGENTS.md` and `.github/copilot-instructions.md`.
2. Add `.github/copilot-instructions.md` with one line: "Follow `CLAUDE.md`, `src/CLAUDE.md`,
   `test/CLAUDE.md`, `specs/CLAUDE.md`." This avoids two copies drifting.
3. Add path-specific files so nested rules load only where they apply:
   ```markdown
   ---
   applyTo: "test/**"
   ---
   Follow test/CLAUDE.md. Test names start with their AC id. Never use .skip/.only.
   ```

### 4.3 Environment (`.github/workflows/copilot-setup-steps.yml`)
The cloud agent runs in a fresh Actions VM. Give it what `npm run verify` needs:
```yaml
name: Copilot Setup Steps
on: workflow_dispatch
jobs:
  copilot-setup-steps:          # this job name is required
    runs-on: ubuntu-latest
    permissions: { contents: read }
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22, cache: npm }
      - run: npm ci             # also runs `prepare`, which installs .githooks
```
Keep `permissions` minimal. Secrets for the agent go in the repo's **copilot** environment, never in files.

### 4.4 Stage agents (P3)
Port each `.claude/agents/*.md` to `.github/agents/<name>.agent.md`. The body copies across almost
unchanged; the front-matter changes:

```markdown
---
name: test-writer
description: Turns every acceptance criterion in a planned spec into failing Vitest tests under test/. Writes tests only.
tools: ["read", "search", "edit", "execute"]
model: <a model your plan offers>
---
(body of .claude/agents/test-writer.md)
```

| Claude Code tools | Copilot alias |
| --- | --- |
| `Read` | `read` |
| `Grep, Glob` | `search` |
| `Edit, Write` | `edit` |
| `Bash` | `execute` |
| `Task` (call a sub-agent) | `agent` |

Notes:
- The planner and reviewer keep "edit only the spec". Copilot cannot scope `edit` to a path, so the
  `preToolUse` hook must enforce it (next step).
- `model:` is honored in VS Code/CLI. Treat model selection on cloud agent as best effort and check
  the docs for your plan.
- Body limit is 30,000 characters per agent.

### 4.5 Orchestration
**In VS Code agent mode or Copilot CLI** (sub-agents supported): create `.github/agents/ship-ticket.agent.md`
with `tools: ["agent", "read", "search", "execute"]` and the body of `.claude/commands/ship-ticket.md`.
Use `handoffs:` (VS Code) to chain planner → test-writer → builder → reviewer with a button between
stages if you want a human checkpoint.

**On Copilot cloud agent** (GitHub.com does not run sub-agents): choose one of
- **A. One issue, one run, stage by stage (recommended).** Issue template "Ship TASK-NNN" assigns
  Copilot with the custom agent `ship-ticket`. That agent runs all four stages itself, in order, and
  the spec status field is the checkpoint. You lose context isolation between stages, so the
  **reviewer moves out of the run**: Copilot code review (which reads `CLAUDE.md` and a `REVIEW.md`)
  plus your CI `spec-check`, or a second Copilot run with the `reviewer` agent on the PR.
- **B. One run per stage.** Four issues or four PR comments (`@copilot` with agent `planner`, then
  `test-writer`, …). Real isolation, more clicks and more Actions minutes.

### 4.6 Gates (P4): `.github/hooks/factory.json`
```json
{
  "version": 1,
  "hooks": {
    "sessionStart": [{ "type": "command", "bash": "node .github/hooks/session-context.mjs", "timeoutSec": 15 }],
    "preToolUse":   [{ "type": "command", "bash": "node .github/hooks/guard.mjs", "timeoutSec": 15 }],
    "postToolUse":  [{ "type": "command", "bash": "node .github/hooks/check-edit.mjs", "timeoutSec": 120 },
                     { "type": "command", "bash": "node .github/hooks/trace.mjs", "timeoutSec": 10 }],
    "agentStop":    [{ "type": "command", "bash": "node .github/hooks/verify-on-stop.mjs", "timeoutSec": 300 }]
  }
}
```
Porting the scripts is mostly an **adapter** around `lib.mjs`, the rules stay the same:

| Concern | Claude Code | Copilot |
| --- | --- | --- |
| Input | `tool_name`, `tool_input` (object) | `toolName`, `toolArgs` (**JSON string**, parse it); CLI also accepts a VS Code-compatible snake_case payload |
| Tool names | `Edit`, `Write`, `Bash` | Copilot's own tool names (check the hooks reference; match on the alias groups above) |
| Block a tool | exit 2 + stderr | exit non-zero, or stdout `{"permissionDecision":"deny","permissionDecisionReason":"…"}` |
| Feed lint errors back | PostToolUse exit 2 | `postToolUse` can only add `additionalContext`; it cannot block |
| Refuse to finish | Stop hook exit 2 | `agentStop` stdout `{"decision":"block","reason":"npm run verify failed: …"}` |
| Loop guard | `stop_hook_active` | Copilot ignores blocks after 8 in a row (agent-scoped); keep your own counter too |
| Project dir | `$CLAUDE_PROJECT_DIR` | hook `cwd` (repo root) |

Important: **hook timeouts fail open** on Copilot. Keep `guard` fast and give `verify` enough
`timeoutSec`, or a slow verify silently lets the agent stop. CI still catches it.

The cheapest honest version: keep the rule logic in one shared module, with two thin entry points
(`.claude/hooks/*.mjs` and `.github/hooks/*.mjs`) so both platforms enforce identical rules.

### 4.7 Permissions, network and humans (P5)
1. **Firewall**: cloud agent's network is allow-listed. Add only what `npm ci` needs (the npm
   registry is in the default list). Add `slack.com` only if a hook must call Slack.
2. **Ruleset on `main`**: require PR, require CI `verify` and `spec-check`, require 1 approval.
   The person who assigned Copilot should not be the only approver.
3. **CODEOWNERS** for `.github/hooks/`, `.github/agents/`, `.github/workflows/`, `.claude/`,
   `scripts/factory/`, quality configs; enable "Require review from Code Owners". This replaces the
   `guard.mjs` "protected file" rule as the **hard** control, because a hook in the same repo the
   agent edits is only as strong as the review on the next PR.
4. **Workflow approval**: by default Actions on Copilot PRs wait for a human with write access.
   Keep that default.
5. **Slack**: on cloud agent there are no permission prompts to forward (`permissionRequest` has no
   effect). Use the Slack GitHub app for "PR ready" and review requests. On **Copilot CLI**, the
   `permissionRequest` and `notification` hooks exist, so `slack-approval.mjs` and `slack-notify.mjs`
   can be adapted with the same input adapter as above.

### 4.8 MCP (optional)
Cloud agent ships with GitHub and Playwright MCP servers. Add others in repo settings or in a custom
agent's `mcp-servers:` (honored on GitHub.com and CLI, not in VS Code). This factory needs none;
add an MCP server only when a spec needs it, and list its tools explicitly rather than `server/*`.

### 4.9 Run it
1. Write the spec with `/new-spec` (Claude Code) or a Copilot prompt file `new-spec.prompt.md`
   wrapping the `write-spec` skill. Merge it with `status: ready`.
2. Open an issue "Ship TASK-004" and assign it to Copilot, selecting the `ship-ticket` agent.
3. Copilot opens a draft PR, runs setup steps, hooks gate each tool call, `agentStop` forces a green
   `verify`, and it requests your review.
4. Approve the Actions run, read the reviewer verdict in the spec's Review notes, merge.
5. Parallel tickets: assign several issues. Each gets its own VM and branch; no worktrees needed.

---

## 5. Microsoft Foundry: step-by-step

### 5.0 Zero-port option: Claude Code on Foundry
If the goal is "run on Azure" rather than "run without Claude Code", point Claude Code at Claude
models deployed in your Foundry resource. Hooks, agents, skills, Slack approvals and worktrees all
stay exactly as they are.
```bash
export CLAUDE_CODE_USE_FOUNDRY=1
export ANTHROPIC_FOUNDRY_RESOURCE=<resource-name>      # name only, not a URL
# auth: `az login` (Entra ID, preferred) or ANTHROPIC_FOUNDRY_API_KEY in your shell / CI secret
export ANTHROPIC_DEFAULT_OPUS_MODEL=<opus deployment>  # used by planner, reviewer
export ANTHROPIC_DEFAULT_SONNET_MODEL=<sonnet deployment>  # used by test-writer, builder
```
Give the identity the **Foundry User** (formerly Azure AI User) role. Pin model versions on the
deployments. In CI, `scripts/factory/parallel.sh` works unchanged with these variables set. This is
the recommended first step for an Azure-first organization.

### 5.1 Target architecture (a native Foundry factory)
```
 GitHub issue / API call
        │
        ▼
 ┌─────────────────────── Agent Framework workflow (Python or .NET) ───────────────────────┐
 │ load-context ─▶ planner ─▶ [HITL if open questions] ─▶ test-writer ─▶ red-check ─▶        │
 │ builder ─▶ verify (deterministic) ─┬─ fail ─▶ builder (≤3)                                │
 │                                     └─ pass ─▶ reviewer ─┬─ CHANGES ─▶ builder (≤2)        │
 │                                                          └─ APPROVE ─▶ commit, push, PR ─▶ notify │
 └──────────────────────────────────────────────────────────────────────────────────────────┘
        │ tools only through: repo-tools MCP server (guarded) · GitHub MCP (PR only)
        ▼
 Sandbox per run (hosted agent session or Azure Container Apps job) with the repo checked out
```
The key design decision: **in Foundry there is no hook layer between the model and the shell.**
The gates move from "hooks around tools" to "the tools are the gates" plus "deterministic steps in
the workflow". That is arguably stronger, because the model never gets a raw shell.

### 5.2 Prerequisites
- Azure subscription, a Foundry resource and project, Azure CLI and `azd`.
- Model deployments: a strong reasoning model for planner and reviewer, a fast coding model for
  test-writer and builder. Claude models are available in Foundry (GA June 2026); Azure OpenAI
  models work equally. Pin versions.
- A GitHub App or fine-grained token scoped to this repo (contents + pull requests), stored as a
  Foundry **project connection** or in Key Vault, never in code.

### 5.3 Context (P2)
- First workflow step clones the repo at the target branch and reads `CLAUDE.md` plus the nested
  file for the stage (`specs/CLAUDE.md` for planner, `test/CLAUDE.md` for test-writer, `src/CLAUDE.md`
  for builder). It also computes what `session-context.mjs` prints (branch, spec statuses).
- That text is prepended to each agent's input. Keep `CLAUDE.md` as the single source; do not copy it
  into agent instructions in the portal, or it drifts.

### 5.4 Stage agents (P3)
Create four agents (prompt agents with `project.agents.create_version`, or Agent Framework `Agent`s):

| Agent | Instructions | Model | Tools |
| --- | --- | --- | --- |
| planner | body of `planner.md` | reasoning model | `read_file`, `search`, `write_spec_section` |
| test-writer | body of `test-writer.md` | coding model | `read_file`, `search`, `write_file(test/**)`, `run_tests` |
| builder | body of `builder.md` | coding model | `read_file`, `search`, `write_file(src/**)`, `run_verify` |
| reviewer | body of `reviewer.md` | reasoning model, **different from builder** if you can | `read_file`, `git_diff`, `run_verify`, `write_spec_section(Review notes)` |

Each stage is a fresh thread/conversation: that is the context isolation the sub-agents give today.

### 5.5 Gates (P4): the guarded tool server
Build one small **repo-tools** service, exposed as an MCP server (or as Agent Framework function
tools if everything runs in one process). It reuses the factory's own rule code:

| Tool | Enforces (ported from) |
| --- | --- |
| `write_file(path, content)` | path allow-list per agent; PROTECTED list; QUALITY_CONFIG; `findSecrets`; `.skip/.only` in `test/` (`guard.mjs`); then eslint + tsc and returns errors (`check-edit.mjs`) |
| `run(cmd)` (only if you must) | a fixed allow-list (`npm run verify`, `npx vitest run`, `git diff`), never free text; DANGEROUS list (`guard.mjs`) |
| `run_verify()` | runs `npm run verify`, saves the log as a run artifact, returns exit + tail (`verify-on-stop.mjs`) |
| `open_pr(branch, body)` | refuses `main`, refuses force push, requires the spec to contain `**Verdict:** APPROVE` |

Register it on each agent with `allowed_tools` restricted to that agent's row, and auth through a
project connection. Run the server inside the same sandbox as the checkout (or in Azure Container Apps
on a private subnet; private MCP endpoints need Standard Agent Setup with BYO VNet).

In the workflow, add the deterministic steps that hooks gave you for free:
- **red-check** after test-writer: run vitest; require that new AC-named tests exist and fail.
- **verify** after builder: `run_verify()` in code, not by asking the model. Loop back on failure.
- **final verify** before PR, mirroring `/ship-ticket` step 6.

Agent Framework **middleware** can additionally log or veto every function call (use it for the
trace and as a second line of defense).

### 5.6 Humans (P5)
- **Planner questions** → workflow **human-in-the-loop**: the executor calls `ctx.request_info(...)`,
  the run pauses with a checkpoint, a small function posts the question to Slack or Teams and resumes
  the run with `responses={request_id: answer}` when the approver replies. Same contract as
  `slack-ask.mjs`: only the named approver's reply counts, a timeout never means "approved".
- **Risky tools** (e.g. `open_pr`, anything touching infra) → `require_approval: "always"` on that MCP
  tool. The response carries `mcp_approval_request`; your Slack bridge answers with
  `mcp_approval_response` (`approve: true/false`). This is the direct equivalent of
  `slack-approval.mjs`.
- **PR ready** → final step posts to Slack (or publish a status agent to Teams).
- **Merge** stays human, in GitHub, behind the same ruleset and CI as today.

### 5.7 Trace and evaluation
- Enable tracing (OpenTelemetry → Application Insights). Each stage, tool call, approval and verify
  result becomes a span; this replaces `.factory/traces/` and `npm run factory:trace`.
- Use Foundry evaluations on reviewer verdicts over time (for example: how often the reviewer
  approved a PR that CI later failed). This is a capability the local factory does not have.

### 5.8 Deploy and run
1. `azd` project with: Foundry project, model deployments, repo-tools container, the workflow as a
   **hosted agent** (sandbox per session), Key Vault, App Insights.
2. Trigger from GitHub: an Actions workflow on `issues: labeled ship` calls the workflow endpoint with
   the spec path, using OIDC federation to Azure (no stored Azure secrets).
3. Parallel tickets: one workflow run per ticket. Each run has its own sandbox and branch.
4. Optional: model the same flow as a **Foundry workflow** (YAML + visual designer, preview) for
   visibility. Keep the Agent Framework code as the source of truth until workflows reach GA.

---

## 6. Gaps and tradeoffs

| Area | GitHub Copilot | Microsoft Foundry |
| --- | --- | --- |
| Effort to port | Low to medium: copy agents, adapt hook I/O, add setup steps | High: you build the orchestrator, sandbox and tool server |
| Context isolation between stages | Full in VS Code/CLI (sub-agents). **None inside one cloud-agent run**; split runs to get it | Full: each stage is its own conversation |
| Strength of gates | Hooks equal to Claude Code for pre-tool and stop. **post-tool cannot block**; **timeouts fail open** | Strongest: the model only has guarded tools; verify is code, not a request |
| Path-scoped edit rights per agent | Not native; enforce in `preToolUse` | Native in your tool server |
| Remote approvals mid-run | Cloud agent: none (by design). CLI: yes via `permissionRequest` | Yes: MCP `require_approval` and workflow HITL with checkpoints |
| Self-protection | Hooks live in the repo the agent edits; rely on CODEOWNERS + default-branch rule | Gates live outside the repo, in a service the agent cannot edit |
| Model choice | Whatever your Copilot plan exposes per surface | Any deployed model, pinned per stage |
| Cost model | Copilot premium requests + Actions minutes | Token billing + sandbox/compute + your own hosting |
| Observability | PR timeline and session logs; build your own JSONL trace | OpenTelemetry tracing and evaluations built in |
| Maturity (Dec 2026) | Hooks, custom agents and skills supported on GitHub.com and CLI; VS Code hooks in preview | Agent Service GA; workflows, toolboxes, skills, memory in preview; hosted agents rolling to GA |
| Lock-in | Low: `CLAUDE.md`, skills and specs are read as-is | Medium: orchestration code is Agent Framework specific; specs and rules stay portable |

### Things that do not carry over cleanly
1. **`stop_hook_active` style "let the second stop through"**: Copilot caps repeated blocks at 8, Foundry
   has no stop event. Encode the loop limit in the orchestrator instead.
2. **`.claude/settings.json` pre-approved commands**: neither platform has a per-command allow-list
   for a shell. Copilot cloud agent does not prompt at all; Foundry should not expose a free shell.
3. **Git worktrees**: not needed on either cloud platform (one VM or sandbox per run), still useful in
   Copilot CLI locally.
4. **Prompt files / slash commands**: IDE-only on Copilot; on Foundry they become workflow inputs.
5. **Secret scanning before a command runs** (`findSecrets` on the command line): keep it in the
   Copilot `preToolUse` hook and in the Foundry tool server. GitHub push protection is a useful extra
   layer on both.

---

## 7. Rollout checklist

**Both**
- [ ] `npm run verify`, `.githooks/`, CI `verify` and `spec-check` unchanged and required by a ruleset
- [ ] CODEOWNERS on factory paths, Code Owner review required
- [ ] One pilot spec (small, already `ready`) shipped end to end before wider use
- [ ] Compare: same spec through Claude Code and the new platform; diff the verdicts and trace

**Copilot**
- [ ] `.github/copilot-instructions.md` pointing to `CLAUDE.md`; `.github/instructions/*.instructions.md`
- [ ] `.github/agents/{planner,test-writer,builder,reviewer,ship-ticket}.agent.md`
- [ ] `.github/hooks/factory.json` + adapters; tested locally by piping sample JSON into each script
- [ ] `copilot-setup-steps.yml` with `npm ci`; firewall allow-list reviewed
- [ ] Issue template "Ship TASK-NNN"

**Foundry**
- [ ] Decide: Claude Code on Foundry (5.0) or native workflow (5.1+)
- [ ] Model deployments pinned; RBAC roles granted to the run identity
- [ ] repo-tools MCP server with the ported rule code and per-agent `allowed_tools`
- [ ] Workflow with red-check, verify loop, review loop, HITL and approval bridge
- [ ] Tracing on; GitHub trigger via OIDC; Slack/Teams bridge with approver id check

---

## 8. Sources
GitHub Copilot
- Customization cheat sheet: https://docs.github.com/en/copilot/reference/customization-cheat-sheet
- Custom instructions support (CLAUDE.md, AGENTS.md per surface): https://docs.github.com/en/copilot/reference/custom-instructions-support
- Custom agents configuration: https://docs.github.com/en/copilot/reference/custom-agents-configuration
- Hooks reference (events, `permissionDecision`, `agentStop`): https://docs.github.com/en/copilot/reference/hooks-reference
- Using hooks with cloud agent: https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/use-hooks
- Cloud agent environment (`copilot-setup-steps.yml`): https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/customize-the-agent-environment
- Agent firewall: https://docs.github.com/en/copilot/how-tos/use-copilot-agents/cloud-agent/customize-the-agent-firewall
- Guardrails tutorial: https://docs.github.com/en/copilot/tutorials/cloud-agent/build-guardrails

Microsoft Foundry
- Agent Service overview: https://learn.microsoft.com/azure/foundry/agents/overview
- MCP tools and `require_approval`: https://learn.microsoft.com/en-us/azure/foundry/agents/how-to/tools/model-context-protocol
- Multi-agent workflows (preview): https://devblogs.microsoft.com/foundry/introducing-multi-agent-workflows-in-foundry-agent-service/
- Build 2026 Agent Service update: https://devblogs.microsoft.com/foundry/agent-service-build2026/
- Agent Framework overview: https://learn.microsoft.com/agent-framework/overview/agent-framework-overview
- Agent Framework human-in-the-loop: https://learn.microsoft.com/agent-framework/workflows/human-in-the-loop
- Claude in Microsoft Foundry GA: https://claude.com/changelog/claude-in-microsoft-foundry-generally-available
- Claude Code on Microsoft Foundry: https://code.claude.com/docs/en/microsoft-foundry
