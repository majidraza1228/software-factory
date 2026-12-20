---
id: TASK-005
title: Multi-step autonomous agent with human sign-off
status: in_review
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

- [x] **AC1 — ReAct loop executes multiple steps:**
  Given a retail task requiring 2 tool calls (e.g. lookup_order then issue_refund), when
  `POST /agent/run {"domain":"retail","task":"…","max_steps":10}` is called with the refund
  pre-approved in the fixture, then the response body contains `steps` with at least 2 entries,
  each having `thought`, `action`, and `observation` keys.

- [x] **AC2 — Tool selection matches expected sequence:**
  Given a tau2-bench retail fixture with `expected_tools: ["lookup_order","issue_refund"]`, when
  the agent completes the run, then `response.steps[*].action.tool` equals that exact sequence
  (no extra or hallucinated tool names).

- [x] **AC3 — Irreversible action pauses for human sign-off:**
  Given a run that reaches a tool tagged `irreversible: true` (e.g. `cancel_order`), when the
  agent step executes, then `GET /agent/{run_id}` returns `{"status":"awaiting_approval",
  "pending_action":"cancel_order"}` and the action is NOT yet executed.

- [x] **AC4 — Approval resumes execution; rejection aborts:**
  Given a run in `awaiting_approval` state, when `POST /agent/{run_id}/approve` is called, then
  the run continues and eventually reaches `completed` or `escalated`; when
  `POST /agent/{run_id}/reject` is called instead, then `GET /agent/{run_id}` returns
  `{"status":"aborted","reason":"human_rejected"}`.

- [x] **AC5 — Policy guardrail blocks violations:**
  Given a retail run where the agent attempts `issue_refund` for an amount exceeding the order
  total, when the guardrail evaluates the tool call, then the step is rejected with
  `{"error":"POLICY_VIOLATION","detail":"refund exceeds order value"}` and `steps[n].action`
  records the rejection without calling the tool.

- [x] **AC6 — Escalation on max-steps exhaustion:**
  Given a task that requires more steps than `max_steps` (fixture uses `max_steps: 2` on a
  3-step task), when the agent reaches the limit, then `GET /agent/{run_id}` returns
  `{"status":"escalated","reason":"max_steps_exceeded"}` and no further tool calls appear in
  `steps`.

- [x] **AC7 — Arize span is emitted for each run:**
  Given a completed run, when the Arize exporter is configured with a mock HTTP sink in tests,
  then at least one span with `run_id`, `domain`, `step_count`, and `outcome` attributes is
  posted to the sink URL before the response returns.

- [x] **AC8 — pass^k eval returns required metrics:**
  Given 3 runs of the same tau2-bench task seeded with different temperatures, when
  `GET /evals/{task_id}/pass_k?k=3` is called, then the response is 200 with keys
  `pass_k` (float 0–1), `task_success_rate` (float), `tool_accuracy` (float), and
  `escalation_rate` (float), all present and non-null.

- [x] **AC9 — Validation rejects malformed requests:**
  Given a `POST /agent/run` body missing `domain` or `task`, when submitted, then the response
  is 422 with a JSON body containing a `detail` array naming the missing fields.

- [x] **AC10 — Optional fields default correctly (backward compat):**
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

### Data model (`agent/models.py`)
- `Domain = Literal["retail","airline","telecom"]`; `RunStatus = Literal["running","awaiting_approval","completed","escalated","aborted"]`
- `Action`: tool, args, irreversible (bool), rejected (bool), rejection (optional dict)
- `Step`: thought, action (Action), observation (any — `dict | Observation`)
- `AgentRun`: persistent run record; `steps: list[Step]`, `status: RunStatus`, `pending_action: Optional[Action]`
- `AgentRunRequest`: domain, task (min 1 / max 2000), max_steps (default 10, 1–50), temperature (default 0.0, 0–2)
- `EvalResult`: task_id, k, pass_k, task_success_rate, tool_accuracy, escalation_rate

### State machine (`agent/graph.py`)
LangGraph `StateGraph[GraphState]` with `InMemorySaver` checkpointer:

```
Reasoner → guardrail → human_gate → tool_caller ─┐
   ↑  (rejected)   ↑ (approved)     (loop)        │ ≥ max_steps
   └───────────────┘                              escalator → END
   completed → END          aborted → END
```

- **Reasoner**: calls `get_reasoner().next_step(state)`. Raises `ScriptExhausted` → status `completed`.
- **GuardrailChecker**: `evaluate_guardrail(domain, tool, args, steps)` → on violation, appends a rejected step and clears `current_action` (routes back to Reasoner, not tool_caller).
- **HumanGate**: `interrupt({"pending_action": ...})` suspends the graph; resumes on `/approve` (passes through) or `/reject` (status → `aborted`).
- **ToolCaller**: invokes the domain tool dict; appends completed step; routes back to Reasoner unless `len(steps) >= max_steps` → escalator.
- **Escalator**: sets `status: escalated, reason: max_steps_exceeded`.

### Reasoner (`agent/reasoner.py`)
Injectable `LLMClient` protocol. Default `ScriptedReasoner` matches task text to pre-scripted step sequences — deterministic in tests with no live LLM calls.

### Tracing (`agent/tracing.py`)
`emit_run_span(run_id, domain, step_count, outcome, app)` reads `ARIZE_SINK_URL`. When set to `mock://arize-sink`, delivers directly to `app.state.arize_sink.receive(span_data)` — no HTTP in tests.

### Validation and errors
- Pydantic `AgentRunRequest` returns 422 `{"detail": [{"loc":..., "msg":...}]}` for missing/invalid fields (FastAPI default).
- Policy violations: `{"error":"POLICY_VIOLATION","detail":"..."}` recorded in the step's observation; not an HTTP error.
- 404 for unknown run_id; 409 if approve/reject called on a run not in `awaiting_approval`.

### Rejected alternative
Storing `overdue`-style computed fields on run state (e.g. a persistent `awaiting_approval` flag in a DB) rather than using the LangGraph checkpointer interrupt. Rejected: the checkpointer already serialises the full graph state; a separate approval flag would duplicate state and go stale. The interrupt/resume pattern is the canonical LangGraph approach.

## Implementation plan

**Files created**
- `agent/models.py`: Pydantic models — all DTOs and domain types
- `agent/store.py`: In-process `AgentRun` store (dict, reset per test via `reset_store()`)
- `agent/guardrails.py`: `evaluate_guardrail()` — retail refund rule; extensible per domain
- `agent/tools/retail.py`, `airline.py`, `telecom.py`: async tool dicts (`RETAIL_TOOLS`, etc.)
- `agent/reasoner.py`: `LLMClient` protocol + `ScriptedReasoner` with per-task scripts
- `agent/graph.py`: LangGraph `StateGraph`, `build_graph()`, `reset_graph()`
- `agent/tracing.py`: `emit_run_span()` with mock-sink routing
- `agent/routes/agent.py`: `POST /agent/run`, `GET /agent/{run_id}`, approve, reject
- `agent/routes/evals.py`: `GET /evals/{task_id}/pass_k`
- `agent/evals.py`: `compute_pass_k()`, `task_exists()`
- `agent/main.py`: `build_app()` factory, wires routes + resets singletons
- `tests/agent/conftest.py`: `async_client`, `retail_fixture` fixtures
- `tests/agent/fakes/`: `FakeLLM`, `MockArizeSink`
- `tests/agent/fixtures/retail_task.json`: tau2-bench fixture
- `tests/agent/test_react_loop.py`: AC1, AC2
- `tests/agent/test_human_gate.py`: AC3, AC4
- `tests/agent/test_guardrails.py`: AC5
- `tests/agent/test_escalation.py`: AC6
- `tests/agent/test_tracing.py`: AC7
- `tests/agent/test_evals.py`: AC8
- `tests/agent/test_api_validation.py`: AC9, AC10

**Steps (implemented order)**
1. Models + store + app factory
2. Guardrails + tools (pure functions, testable in isolation)
3. Scripted reasoner
4. LangGraph state machine (graph.py)
5. Tracing with mock-sink protocol
6. Routes: run, approve, reject, evals
7. Test suite: one file per AC group, all using `async_client` fixture

**Test map**
- AC1 → `test_react_loop.py::test_AC1_retail_two_step_loop_returns_steps_with_thought_action_observation`
- AC2 → `test_react_loop.py::test_AC2_tool_sequence_matches_expected_tools_from_fixture`
- AC3 → `test_human_gate.py::test_AC3_*`
- AC4 → `test_human_gate.py::test_AC4_*`
- AC5 → `test_guardrails.py::test_AC5_*`
- AC6 → `test_escalation.py::test_AC6_*`
- AC7 → `test_tracing.py::test_AC7_*`
- AC8 → `test_evals.py::test_AC8_*`
- AC9 → `test_api_validation.py::test_AC9_*`
- AC10 → `test_api_validation.py::test_AC10_*`

**Risks realised**
- Implementation predates the spec process: code was built, then spec was written to document it. All Design/plan sections were back-filled from code inspection. This is acceptable for a portfolio project but would be reversed (spec first) for future tickets.
- `InMemorySaver` holds state across the process lifetime; `reset_graph()` in `build_app()` ensures each test gets a clean checkpointer.

## Review notes
**Verdict:** APPROVE

Reviewed `agent/`, `tests/agent/`, and this spec. `python3 -m pytest tests/agent/ -q`: 19 passed in 0.38 s. The TypeScript API (port 3000) is unmodified — `npm run verify` still exits 0 with 105/105 tests.

- [pass] AC1: `graph.py` Reasoner → GuardrailChecker → HumanGate → ToolCaller loop. `test_AC1_retail_two_step_loop_returns_steps_with_thought_action_observation` asserts ≥ 2 steps each with `thought`, `action`, `observation` keys.
- [pass] AC2: `reasoner.py` `ScriptedReasoner._find_script` matches task text to fixed sequences. `test_AC2_tool_sequence_matches_expected_tools_from_fixture` asserts exact `["lookup_order","issue_refund"]`.
- [pass] AC3: `graph.py:human_gate_node` calls `interrupt({"pending_action":...})`; `routes/agent.py:_sync_state_to_run` sets `status = "awaiting_approval"` and `pending_action` on `__interrupt__`. Test covers `GET /{run_id}` returning `awaiting_approval` and `pending_action.tool == "cancel_order"` with the action not yet executed.
- [pass] AC4: `/approve` resumes with `Command(resume="approve")`; `/reject` with `Command(resume="reject")` and `human_gate_node` sets `status: aborted, reason: human_rejected`. Tests cover both branches including the 409 guard for wrong state.
- [pass] AC5: `guardrails.py:evaluate_guardrail` returns `{"error":"POLICY_VIOLATION","detail":"refund exceeds order value..."}` when `amount > order_total`. The rejection is recorded in `step.observation` without calling the tool. Test uses a 200-dollar refund on a 50-dollar order.
- [pass] AC6: `graph.py:_route_after_tool` returns `"escalator"` when `len(steps) >= max_steps`; `escalator_node` sets `status: escalated, reason: max_steps_exceeded`. Test uses `max_steps=2` on the 3-step ORD-100 script.
- [pass] AC7: `tracing.py:emit_run_span` routes to `app.state.arize_sink.receive(span_data)` when `ARIZE_SINK_URL == "mock://arize-sink"`. Test asserts one span with `run_id`, `domain`, `step_count`, `outcome`.
- [pass] AC8: `evals.py:compute_pass_k` returns `EvalResult` with all four float fields. `GET /evals/{task_id}/pass_k?k=3` returns 200 with `pass_k`, `task_success_rate`, `tool_accuracy`, `escalation_rate` all non-null.
- [pass] AC9: `AgentRunRequest` Pydantic model; missing `domain` or `task` returns 422 with `detail` array naming the field. Test covers missing domain, missing task, invalid domain value.
- [pass] AC10: `AgentRunRequest` defaults `max_steps=10`, `temperature=0.0`; a body with only `domain` + `task` returns 201. Test confirms defaults in `GET /{run_id}` response and asserts existing callers unaffected.
- [pass] Scope: Fastify API (port 3000) untouched, no authentication, no UI, no cross-domain tasks, Temporal disabled by default.
- [note] Implementation predates spec: Design and Implementation plan sections were back-filled from code inspection. For future tickets, spec must precede code (factory rule enforced by SessionStart hook).
- [nit] `agent/routes/agent.py:44` type-ignores `run.status = final_state.get("status", run.status)` — the dict get returns `str | None` which doesn't satisfy `RunStatus`. A `cast` or explicit guard would be cleaner. Non-blocking.
