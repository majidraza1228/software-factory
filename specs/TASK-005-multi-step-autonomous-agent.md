---
id: TASK-005
title: Multi-step autonomous agent with human sign-off
status: ready
owner: majidraza1228
---

# TASK-005: Multi-step autonomous agent with human sign-off

## Problem
AI assistants today answer in one shot: they receive a question and reply.
Real customer-support work requires several back-and-forth decisions — look up an order, check
the return policy, then decide whether to approve a refund. Without a ReAct-style loop,
multi-step tasks either fail or require the engineer to hard-code every branch. We need an
autonomous agent that reasons, calls a tool, reads the result, and decides again — with traces
visible to operators and a mandatory human checkpoint before irreversible actions.

This is **Project 5** in the portfolio series: a standalone Python/FastAPI service (port 8000),
separate from the Fastify task-tracking API (port 3000). It is benchmarked against tau2-bench
customer-support tasks (retail, airline, telecom domains) and proves where the human sits, what
evals were built, and how traces were debugged.

## Scope
- **In:**
  - ReAct loop: thought → tool-call → observation, up to `max_steps` per run
  - Three domain tool-sets: retail (lookup_order, cancel_order, issue_refund), airline
    (lookup_booking, change_seat, cancel_flight), telecom (lookup_account, adjust_plan, waive_fee)
  - Policy guardrails: domain-specific rules enforced before each tool call (e.g. refund ≤ order
    value, seat change only before check-in)
  - Human approval gate: runs pause before any tool tagged `irreversible: true`; POST
    `/agent/{run_id}/approve` or `/agent/{run_id}/reject` resumes or aborts
  - LangGraph for state machine and tool wiring; MCP Python SDK for tool transport
  - FastAPI routes: `POST /agent/run`, `GET /agent/{run_id}`, `POST /agent/{run_id}/approve`,
    `POST /agent/{run_id}/reject`, `GET /evals/{task_id}/pass_k`
  - Arize tracing: each run emits a span with run_id, domain, steps taken, and final outcome
  - Eval harness: task-success rate, tool accuracy, escalation rate, pass^k over k independent
    runs of the same task
  - Docker + Cloud Run deployment config (Dockerfile, `deploy.sh`)
  - Temporal integration as an **optional** durable layer (feature-flagged, off by default)
- **Out:**
  - UI / frontend (curl and test harness only)
  - Fine-tuning or model training
  - Cross-domain tasks (each run targets one domain)
  - Authentication / authorization on the FastAPI service (assumed internal)
  - Modifying the existing Fastify task-tracking API (port 3000)
  - Temporal enabled in the default Docker image
  - SLA monitoring, alerting, or dashboards beyond Arize span logging

## Acceptance criteria

Each AC is testable with `pytest` + `httpx.AsyncClient(app=app)` (FastAPI's equivalent of
`app.inject()`).

- [ ] **AC1 — ReAct loop executes multiple steps:**
  Given a retail task requiring 2 tool calls (e.g. lookup_order then issue_refund), when
  `POST /agent/run {"domain":"retail","task":"…","max_steps":10}` is called with the refund
  pre-approved in the fixture, then the response body contains `steps` with at least 2 entries,
  each having `thought`, `action`, and `observation` keys.

- [ ] **AC2 — Tool selection matches expected sequence:**
  Given a tau2-bench retail fixture with `expected_tools: ["lookup_order","issue_refund"]`, when
  the agent completes the run, then `response.steps[*].action.tool` equals that exact sequence
  (no extra or hallucinated tool names).

- [ ] **AC3 — Irreversible action pauses for human sign-off:**
  Given a run that reaches a tool tagged `irreversible: true` (e.g. `cancel_order`), when the
  agent step executes, then `GET /agent/{run_id}` returns `{"status":"awaiting_approval",
  "pending_action":"cancel_order"}` and the action is NOT yet executed.

- [ ] **AC4 — Approval resumes execution; rejection aborts:**
  Given a run in `awaiting_approval` state, when `POST /agent/{run_id}/approve` is called, then
  the run continues and eventually reaches `completed` or `escalated`; when
  `POST /agent/{run_id}/reject` is called instead, then `GET /agent/{run_id}` returns
  `{"status":"aborted","reason":"human_rejected"}`.

- [ ] **AC5 — Policy guardrail blocks violations:**
  Given a retail run where the agent attempts `issue_refund` for an amount exceeding the order
  total, when the guardrail evaluates the tool call, then the step is rejected with
  `{"error":"POLICY_VIOLATION","detail":"refund exceeds order value"}` and `steps[n].action`
  records the rejection without calling the tool.

- [ ] **AC6 — Escalation on max-steps exhaustion:**
  Given a task that requires more steps than `max_steps` (fixture uses `max_steps: 2` on a
  3-step task), when the agent reaches the limit, then `GET /agent/{run_id}` returns
  `{"status":"escalated","reason":"max_steps_exceeded"}` and no further tool calls appear in
  `steps`.

- [ ] **AC7 — Arize span is emitted for each run:**
  Given a completed run, when the Arize exporter is configured with a mock HTTP sink in tests,
  then at least one span with `run_id`, `domain`, `step_count`, and `outcome` attributes is
  posted to the sink URL before the response returns.

- [ ] **AC8 — pass^k eval returns required metrics:**
  Given 3 runs of the same tau2-bench task seeded with different temperatures, when
  `GET /evals/{task_id}/pass_k?k=3` is called, then the response is 200 with keys
  `pass_k` (float 0–1), `task_success_rate` (float), `tool_accuracy` (float), and
  `escalation_rate` (float), all present and non-null.

- [ ] **AC9 — Validation rejects malformed requests:**
  Given a `POST /agent/run` body missing `domain` or `task`, when submitted, then the response
  is 422 with a JSON body containing a `detail` array naming the missing fields.

- [ ] **AC10 — Optional fields default correctly (backward compat):**
  Given a `POST /agent/run` body with only `domain` and `task` (no `max_steps`, no `temperature`),
  when submitted, then the run starts with `max_steps: 10` and `temperature: 0.0` defaults and
  returns 201; existing callers that omit optional fields are unaffected by any future optional
  field addition.

## API / interface changes

**New service on port 8000. No changes to the Fastify API (port 3000).**

```
POST /agent/run
  Request:  { domain: "retail"|"airline"|"telecom", task: string,
               max_steps?: int (default 10), temperature?: float (default 0.0) }
  Response: 201 { run_id: uuid, status: "running" }

GET  /agent/{run_id}
  Response: 200 { run_id, status, domain, steps: [Step], outcome?: string }
  Step:     { thought: string, action: { tool: string, args: object, irreversible: bool },
              observation: string | { error: string, detail: string } }
  status:   "running" | "awaiting_approval" | "completed" | "escalated" | "aborted"

POST /agent/{run_id}/approve
POST /agent/{run_id}/reject   { reason?: string }
  Both: 200 { run_id, status }

GET  /evals/{task_id}/pass_k?k=N
  Response: 200 { task_id, k, pass_k, task_success_rate, tool_accuracy, escalation_rate }
```

Error shape (non-breaking; Fastify API unchanged):
```json
{ "error": "POLICY_VIOLATION", "detail": "refund exceeds order value" }
{ "detail": [{ "loc": ["body","domain"], "msg": "field required" }] }
```

## Non-functional
- **New dependencies** (all Python):
  - `langgraph` — state machine and tool orchestration (justification: spec requirement)
  - `mcp` — MCP Python SDK for tool transport (justification: spec requirement)
  - `fastapi` + `uvicorn` — HTTP layer (justification: spec requirement)
  - `opentelemetry-sdk` + `arize-otel` — tracing to Arize (justification: spec requirement)
  - `temporalio` — optional durable layer, installed but not enabled by default
  - `httpx` + `pytest-asyncio` — test client
- **Performance:** Each test run must complete in under 30 s with mocked LLM and tool calls.
- **Security:** No secrets in source; `ANTHROPIC_API_KEY`, `ARIZE_API_KEY`, `ARIZE_SPACE_ID` read
  from environment variables and documented in `.env.example`. LLM calls are mocked in tests.
- **Backward compat:** The Fastify task-tracking API (port 3000) is not modified and all its
  existing tests continue to pass. TASK-005 is a separate service with a separate process.
- **Assumptions:**
  1. Claude (`claude-sonnet-4-6`) is the underlying LLM; swapping models is out of scope.
  2. Tool results and LLM responses are mocked in automated tests; no live API calls in CI.
  3. Run state is held in-process (dict); no database persistence for this ticket (SQLite
     persistence is TASK-004 on the Fastify side and would be a follow-up for this service).
  4. The tau2-bench fixtures used in ACs are static JSON files committed under `tests/fixtures/`.
  5. Arize spans are verified against a mock HTTP sink in tests, not against the real Arize cloud.
  6. Human-approval waits are synchronous in tests (approve/reject called immediately after pause).
  7. Temporal integration is wired but disabled via `ENABLE_TEMPORAL=false`; enabling it is out of
     scope for this ticket.
  8. `pass^k` evaluation samples are pre-seeded (deterministic seeds) in tests so the metric
     calculation is covered without requiring k real LLM runs.
  9. The `max_steps` guard applies to the total number of tool-call steps, not thought steps.
  10. Policy rules are hard-coded per domain (no runtime-configurable policy engine).

## Design
_Filled in by the `planner` agent (Design stage): data model and type changes, API contract,
validation rules, error cases, and alternatives considered._

## Implementation plan
_Filled in by the `planner` agent (Plan stage): files to touch, ordered steps, AC-to-test map, risks._

## Review notes
_Filled in by the `reviewer` agent: verdict and findings._
