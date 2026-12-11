# How the factory works, in diagrams

Five diagrams, from the big picture down to the safety gates. GitHub renders them; in an editor,
use a Mermaid preview (VS Code: "Markdown Preview Mermaid Support").

## 1. The big picture: idea to merged PR

```mermaid
flowchart LR
    H([You]) -->|"/new-factory repo-url goal"| NF[Install the factory<br/>in a repo]
    NF -->|first tickets| NS
    H -->|"/new-spec idea"| NS[Write spec<br/>specs/TASK-NNN.md]
    NS -->|"checkpoint: approve ACs?"| CP1{You approve}
    CP1 -->|deny + reason| NS
    CP1 -->|approve| ST["/ship-ticket spec<br/>(own worktree + branch)"]
    ST --> PR[Pull request<br/>verdict + verify log]
    PR --> CI{CI: verify +<br/>spec reviewed}
    CI -->|red| ST
    CI -->|green| RV([You review<br/>and merge])
    RV --> M[(main)]
```

Several ready specs at once: `/parallel-tickets TASK-002 TASK-003` runs one `/ship-ticket` per
worktree, so they never touch each other or `main`.

## 2. Inside `/ship-ticket`: one sub-agent per stage

Each stage runs in a fresh sub-agent with only the tools it needs. The spec's `status` moves forward
as each stage finishes.

```mermaid
sequenceDiagram
    autonumber
    participant O as Orchestrator<br/>(/ship-ticket)
    participant P as planner
    participant T as test-writer
    participant B as builder
    participant R as reviewer
    participant S as Spec file
    participant G as GitHub

    O->>S: check status = ready
    O->>P: plan the spec
    P->>S: Design + Implementation plan, status planned
    opt planner has open questions
        O-->>O: ask you (Slack checkpoint or session)
    end
    O->>T: write tests
    T->>S: failing AC-named tests (red), status in_progress
    O->>B: make tests pass
    B->>B: smallest src/ change, npm run verify green
    B->>S: tick ACs, status in_review
    O->>R: review diff vs spec
    alt CHANGES REQUESTED (max 2 loops)
        R->>B: findings
        B->>R: fixed, verify green
    end
    R->>S: Verdict: APPROVE in Review notes
    O->>G: commit TASK-NNN, push branch, open PR
    O-->>O: notify "PR ready" (Slack if installed)
```

## 3. Spec status

```mermaid
stateDiagram-v2
    [*] --> ready: /new-spec (you approve the ACs)
    ready --> planned: planner
    planned --> in_progress: test-writer (red tests)
    in_progress --> in_review: builder (verify green)
    in_review --> in_progress: reviewer requests changes
    in_review --> done: reviewer approves, PR merged
    done --> [*]
```

## 4. Safety gates: every layer an agent's action passes through

The hooks stop a bad action before it happens; git hooks and CI catch anything that still slips
through, for any tool (Claude Code, Copilot, Codex) or person.

```mermaid
flowchart TD
    A[Agent wants to edit a file<br/>or run a command] --> G1{"guard.mjs (PreToolUse)<br/>protected file? secret?<br/>force push / push to main / rm -rf?<br/>.skip / .only in tests?"}
    G1 -->|yes| X1[Blocked, with the reason]
    G1 -->|no| G2{"Needs permission?<br/>(not on the allow list)"}
    G2 -->|yes| SL["Ask you: Slack approval hook<br/>if installed, else local prompt"]
    SL -->|deny| X2[Not run, reason sent to agent]
    SL -->|approve| RUN
    G2 -->|no| RUN[Action runs]
    RUN --> G3{"check-edit.mjs (PostToolUse)<br/>lint + types on the edited file"}
    G3 -->|errors| FIX[Agent fixes them now]
    G3 -->|ok| G4{"verify-on-stop.mjs (Stop)<br/>npm run verify"}
    G4 -->|fails| FIX
    G4 -->|green| C{"git pre-commit + commit-msg<br/>secrets, lint, types, tests,<br/>TASK-NNN: subject"}
    C -->|fails| FIX
    C -->|ok| CI{"CI on the PR<br/>verify + spec has APPROVE"}
    CI -->|fails| FIX
    CI -->|green| HR([Human review and merge])
    FIX --> A
```

Every hook decision (blocks, edits, verify runs, Slack answers) is logged; see it with
`npm run factory:trace`.

## 5. Where the rules come from

```mermaid
flowchart LR
    AG["AGENTS.md<br/>(root + src/ test/ specs/)<br/>the one set of rules"]
    CL["CLAUDE.md<br/>@AGENTS.md + Claude-only notes"] -->|imports| AG
    CP[".github/copilot-instructions.md"] -->|points to| AG
    CC([Claude Code]) --> CL
    CX([Codex]) --> AG
    GC([Copilot coding agent]) --> AG
    GH([Copilot Chat]) --> CP
    AG -->|each stage's steps| ST[".claude/agents/*.md<br/>planner, test-writer,<br/>builder, reviewer"]
```

More detail: [WALKTHROUGH.md](WALKTHROUGH.md) (one ticket end to end),
[sdlc-pipeline.md](sdlc-pipeline.md) (stage exit criteria),
[SLACK-APPROVALS.md](SLACK-APPROVALS.md) (remote approvals).
