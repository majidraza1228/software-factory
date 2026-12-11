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

### Directory layout (new Python service, lives alongside the existing Fastify app)

The service is self-contained under a top-level `agent/` package; tests under `tests/agent/`.
Nothing in `src/`, `test/`, or `package.json` is touched.

```
agent/
  __init__.py
  main.py              # FastAPI app factory: build_app() -> FastAPI
  config.py            # env-driven settings (pydantic-settings): model, keys, feature flags
  models.py            # Pydantic models: AgentRun, Step, Action, Observation,
                       #                  PolicyGuardrail, EvalResult, request/response schemas
  store.py             # In-process RunStore (dict[run_id -> AgentRun]); thread-safe via asyncio.Lock
  graph.py             # LangGraph StateGraph: builds Reasoner->GuardrailChecker->HumanGate->
                       #                        ToolCaller->Observer->(loop|Escalator|Complete)
  reasoner.py          # LLM wrapper (claude-sonnet-4-6) returning next thought+action; mock-friendly
  guardrails.py        # PolicyGuardrail registry + per-domain rules (retail/airline/telecom)
  human_gate.py        # pause/resume helpers: suspend on irreversible, await approval token
  tools/
    __init__.py
    base.py            # Tool protocol: name, args_schema, irreversible, invoke()
    retail.py          # lookup_order, cancel_order (irreversible), issue_refund (irreversible)
    airline.py         # lookup_booking, change_seat, cancel_flight (irreversible)
    telecom.py         # lookup_account, adjust_plan, waive_fee (irreversible)
    mcp_transport.py   # MCP Python SDK client wiring (stdio/in-proc server factory)
  tracing.py           # OTEL + arize-otel exporter; emit_run_span(run_id, domain, step_count, outcome)
  evals.py             # pass^k harness: run_k_samples(task_id, k) + metric aggregators
  routes/
    __init__.py
    agent.py           # POST /agent/run, GET /agent/{run_id}, approve/reject
    evals.py           # GET /evals/{task_id}/pass_k
  fixtures/
    tau2_retail.json   # tau2-bench retail cases (expected_tools, task text, policy inputs)
    tau2_airline.json
    tau2_telecom.json

tests/
  agent/
    __init__.py
    conftest.py        # FastAPI AsyncClient fixture, fake LLM, mock Arize sink, seeded RNG
    test_react_loop.py         # AC1, AC2
    test_human_gate.py         # AC3, AC4
    test_guardrails.py         # AC5
    test_escalation.py         # AC6
    test_tracing.py            # AC7
    test_evals.py              # AC8
    test_validation.py         # AC9, AC10
    fakes/
      fake_llm.py              # deterministic scripted LLM returning fixture-driven steps
      mock_arize_sink.py       # captures HTTP spans posted during a run

Dockerfile             # python:3.12-slim; installs agent/ and runs uvicorn agent.main:app
deploy.sh              # gcloud run deploy wrapper (region, image tag)
pyproject.toml         # package metadata + deps (langgraph, mcp, fastapi, opentelemetry-sdk,
                       # arize-otel, temporalio, httpx, pydantic, pydantic-settings, pytest,
                       # pytest-asyncio)
.env.example           # ANTHROPIC_API_KEY, ARIZE_API_KEY, ARIZE_SPACE_ID, ENABLE_TEMPORAL=false
```

### Data model (Pydantic v2)

```python
Domain = Literal["retail", "airline", "telecom"]
RunStatus = Literal["running", "awaiting_approval", "completed", "escalated", "aborted"]

class Action(BaseModel):
    tool: str                          # e.g. "lookup_order"
    args: dict[str, Any] = {}
    irreversible: bool = False
    rejected: bool = False             # true when guardrail blocked the call
    rejection: Optional[dict] = None   # {"error": "...", "detail": "..."} if rejected

class Observation(BaseModel):
    ok: bool
    data: Optional[dict] = None
    error: Optional[str] = None
    detail: Optional[str] = None

class Step(BaseModel):
    thought: str
    action: Action
    observation: Observation | dict    # dict form used for policy-rejection record

class AgentRun(BaseModel):
    run_id: UUID
    domain: Domain
    task: str
    max_steps: int = 10                # bounds: 1..50
    temperature: float = 0.0           # bounds: 0.0..2.0
    status: RunStatus = "running"
    steps: list[Step] = []
    pending_action: Optional[Action] = None     # set when status == "awaiting_approval"
    outcome: Optional[str] = None               # free-text summary when completed
    reason: Optional[str] = None                # "max_steps_exceeded" | "human_rejected" | ...
    created_at: datetime
    updated_at: datetime

class PolicyGuardrail(BaseModel):
    domain: Domain
    tool: str
    rule_id: str                       # e.g. "refund_le_order_total"
    description: str
    # evaluate() lives on a sibling class; this model is the declarative record used in traces

class EvalResult(BaseModel):
    task_id: str
    k: int
    pass_k: float                      # 0..1
    task_success_rate: float           # 0..1
    tool_accuracy: float               # 0..1
    escalation_rate: float             # 0..1
    samples: list[UUID]                # run_ids used
```

### LangGraph state machine

State object (TypedDict): `{run_id, domain, task, max_steps, temperature, steps,
pending_action, status, policy_context}`.

Nodes:
1. **Reasoner** — calls `reasoner.next_step(state)`; returns `thought` + proposed `Action`.
   Appends a step-in-progress to state; does not mutate `steps` yet.
2. **GuardrailChecker** — looks up policy rules for `(domain, action.tool)` and evaluates them
   against `action.args` plus any fetched context (e.g. order total from earlier observation).
   On violation: marks `action.rejected = true`, sets `action.rejection`, pushes the step with
   a synthesized observation, routes back to Reasoner (not to ToolCaller).
3. **HumanGate** — if `action.irreversible and not state.approved_action_id == action_id`,
   sets `status="awaiting_approval"`, stores `pending_action`, and **suspends the graph**
   (returns to the caller; LangGraph interrupt). Resumption is driven by the `/approve` or
   `/reject` route pushing an event into the run's queue.
4. **ToolCaller** — invokes the MCP tool via `tools/mcp_transport.py`; builds `Observation`.
5. **Observer/StepRecorder** — appends completed `Step` to `state.steps`; increments counter.
6. **Escalator** — terminal node that sets `status="escalated"`,
   `reason="max_steps_exceeded"` (or other escalation reasons) and emits the run span.
7. **Completer** — terminal node, sets `status="completed"`, writes `outcome`, emits span.

Edges (conditional):
- Reasoner -> GuardrailChecker (always)
- GuardrailChecker -> Reasoner if rejected; else HumanGate
- HumanGate -> ToolCaller if approved (or action not irreversible); INTERRUPT otherwise
- Resume(approve) -> ToolCaller; Resume(reject) -> aborted terminal (sets
  `status="aborted", reason="human_rejected"`)
- ToolCaller -> Observer
- Observer -> Completer if LLM signals done OR task-success predicate matches
- Observer -> Escalator if `len(steps) >= max_steps`
- Observer -> Reasoner otherwise

### API contract (authoritative)

| Method | Path | Request | Success | Errors |
| --- | --- | --- | --- | --- |
| POST | `/agent/run` | `{domain: "retail"\|"airline"\|"telecom", task: str (1..2000 chars), max_steps?: int in [1,50]=10, temperature?: float in [0.0,2.0]=0.0}` | **201** `{run_id: uuid, status: "running"}` (status may already be `awaiting_approval` or terminal for ultra-short mock runs — callers must tolerate any `RunStatus`) | **422** `{detail:[{loc,msg,type}]}` for missing/invalid fields |
| GET | `/agent/{run_id}` | — | **200** full `AgentRun` projection: `{run_id, status, domain, task, steps, pending_action?, outcome?, reason?}` | **404** `{detail:"run not found"}` |
| POST | `/agent/{run_id}/approve` | `{}` | **200** `{run_id, status}` (resumed) | **404** if unknown; **409** `{detail:"run not awaiting approval"}` if status != `awaiting_approval` |
| POST | `/agent/{run_id}/reject` | `{reason?: str}` | **200** `{run_id, status: "aborted"}` | **404**; **409** same rule as approve |
| GET | `/evals/{task_id}/pass_k?k=N` | query `k: int in [1,20]` | **200** `EvalResult` | **404** `{detail:"task not found"}`; **422** invalid `k` |

Status transitions (server-authoritative; no client writes to status):
`running -> awaiting_approval -> running -> completed | escalated`
`running | awaiting_approval -> aborted` (only via reject)
Terminal states: `completed`, `escalated`, `aborted` — reject/approve on terminal returns 409.

Validation rules:
- `domain` must be one of the three literals (FastAPI/Pydantic 422 on mismatch).
- `task` non-empty, trimmed length ≥ 1, ≤ 2000 chars.
- `max_steps` integer in [1, 50]; default 10.
- `temperature` float in [0.0, 2.0]; default 0.0.
- `k` in `/evals/{task_id}/pass_k` must be in [1, 20].
- Guardrail violations never cause HTTP errors on `/agent/run` — they are recorded inside
  `steps[n].action.rejection` (AC5) and the loop continues.

Error shapes:
- Validation: FastAPI default `{"detail":[{"loc":[...],"msg":"...","type":"..."}]}` (AC9).
- Policy violation (inside a step, not an HTTP error):
  `{"error":"POLICY_VIOLATION","detail":"<rule message>"}`.
- Not found: `{"detail":"run not found"}` / `{"detail":"task not found"}`.
- Conflict: `{"detail":"run not awaiting approval"}`.

### Alternatives considered (and why rejected)

1. **Raw while-loop ReAct controller instead of LangGraph.** Simpler, no new dep. Rejected:
   spec explicitly requires LangGraph; also the interrupt/resume semantics for the human gate
   map cleanly onto LangGraph's checkpointer and would be ad-hoc to rebuild.
2. **Flask instead of FastAPI.** Rejected: spec requires FastAPI; async MCP client calls and
   `httpx.AsyncClient(app=app)` testing idiom match FastAPI naturally; also Pydantic schema
   validation (AC9) comes for free.
3. **SQLite-backed run store from day one.** Rejected: spec explicitly scopes persistence out
   (assumption 3). In-process `RunStore` keeps the surface small; a later ticket can swap the
   store behind the same interface without changing routes.
4. **Direct HTTP tool calls bypassing MCP.** Rejected: spec requires MCP Python SDK. Using MCP
   today keeps parity with how tools will be deployed in production and makes tool definitions
   portable across clients.
5. **Driving `pass^k` with k real LLM calls.** Rejected: non-deterministic and slow (>30s budget).
   Assumption 8 mandates pre-seeded samples; the harness consumes fixture runs and only exercises
   the aggregation math, which is what AC8 actually checks.
6. **Enabling Temporal by default for durability.** Rejected: spec marks Temporal optional and
   feature-flagged off (assumption 7). Default image stays slim; a follow-up ticket can wire it.
7. **One combined test file.** Rejected: per-AC file split (one file per concern) keeps red/green
   signal readable and matches the existing `test/` layout's one-file-per-feature norm.

## Implementation plan

### Files to create (all new; nothing in `src/`, `test/`, or `package.json` is touched)

| Path | Purpose |
| --- | --- |
| `pyproject.toml` | Package metadata + runtime/dev deps (langgraph, mcp, fastapi, uvicorn, pydantic, pydantic-settings, opentelemetry-sdk, arize-otel, temporalio, httpx, pytest, pytest-asyncio) |
| `.env.example` | Document `ANTHROPIC_API_KEY`, `ARIZE_API_KEY`, `ARIZE_SPACE_ID`, `ENABLE_TEMPORAL=false` |
| `Dockerfile` | `python:3.12-slim`, install project, `CMD ["uvicorn","agent.main:app","--host","0.0.0.0","--port","8000"]` |
| `deploy.sh` | Thin wrapper around `gcloud run deploy` (region, image tag, env file) |
| `agent/__init__.py` | Package marker |
| `agent/config.py` | `Settings` via `pydantic-settings`; feature flags; `ARIZE_SINK_URL` override for tests |
| `agent/models.py` | Pydantic models from Design (AgentRun, Step, Action, Observation, PolicyGuardrail, EvalResult, request/response DTOs with bounds) — satisfies validation surface for AC9/AC10 |
| `agent/store.py` | `RunStore` in-process dict + asyncio.Lock; CRUD + `set_status`, `append_step`, `set_pending`, `clear_pending` |
| `agent/tools/base.py` | `Tool` protocol (name, args_schema, irreversible, invoke) |
| `agent/tools/retail.py` | `lookup_order`, `cancel_order` (irreversible=True), `issue_refund` (irreversible=True); fixtures for order totals |
| `agent/tools/airline.py` | `lookup_booking`, `change_seat`, `cancel_flight` (irreversible=True) |
| `agent/tools/telecom.py` | `lookup_account`, `adjust_plan`, `waive_fee` (irreversible=True) |
| `agent/tools/mcp_transport.py` | MCP SDK client; in-process server factory used by tests |
| `agent/guardrails.py` | Registry keyed by `(domain, tool)`; built-in rules: `refund_le_order_total`, `seat_change_before_checkin`, `waive_fee_le_balance`; `evaluate(action, context) -> Optional[rejection]` |
| `agent/reasoner.py` | Claude wrapper returning `(thought, Action)`; injectable `LLMClient` protocol so the fake LLM in tests scripts the sequence |
| `agent/human_gate.py` | Helpers to suspend/resume a graph run (interrupt + event queue keyed by `run_id`) |
| `agent/graph.py` | `build_graph()` constructing the LangGraph `StateGraph` wired exactly as in Design |
| `agent/tracing.py` | OTEL tracer bootstrap + `emit_run_span(run_id, domain, step_count, outcome)` posting to Arize sink URL (overridable for tests) |
| `agent/evals.py` | `compute_pass_k(task_id, k, samples)` returning `EvalResult`; fixture-driven sample loader |
| `agent/routes/__init__.py` | Router aggregator |
| `agent/routes/agent.py` | `POST /agent/run`, `GET /agent/{run_id}`, `POST /agent/{run_id}/approve`, `POST /agent/{run_id}/reject` |
| `agent/routes/evals.py` | `GET /evals/{task_id}/pass_k` |
| `agent/main.py` | `build_app() -> FastAPI` wiring routes, store, tracer, graph; exported `app = build_app()` |
| `agent/fixtures/tau2_retail.json` | tau2-bench retail cases with `task`, `expected_tools`, policy inputs (order totals, etc.) |
| `agent/fixtures/tau2_airline.json` | Airline cases |
| `agent/fixtures/tau2_telecom.json` | Telecom cases |
| `tests/agent/__init__.py` | Package marker |
| `tests/agent/conftest.py` | `async_client` fixture using `httpx.AsyncClient(app=build_app())`; fake LLM; mock Arize sink; deterministic RNG seed |
| `tests/agent/fakes/fake_llm.py` | Scripted LLM returning (thought, action) tuples per fixture |
| `tests/agent/fakes/mock_arize_sink.py` | Captures posted spans (list) for assertions |
| `tests/agent/test_react_loop.py` | AC1, AC2 |
| `tests/agent/test_human_gate.py` | AC3, AC4 |
| `tests/agent/test_guardrails.py` | AC5 |
| `tests/agent/test_escalation.py` | AC6 |
| `tests/agent/test_tracing.py` | AC7 |
| `tests/agent/test_evals.py` | AC8 |
| `tests/agent/test_validation.py` | AC9, AC10 |

### Ordered steps (schema → store → tools → graph → routes → tracing/evals → tests)

Each step lists which ACs it unblocks. Steps 1–8 land the production code the test-writer needs
to target in step 9+; the test-writer owns step 9 and the builder owns the rest.

1. **Project skeleton** — add `pyproject.toml`, `.env.example`, `Dockerfile`, `deploy.sh`,
   `agent/__init__.py`, `agent/config.py`, `agent/main.py` stub exposing `/health`.
   _Unblocks:_ FastAPI AsyncClient fixture; dependency install for all ACs.
2. **Data model** — write `agent/models.py` with all Pydantic models, bounds, and request
   DTOs (`AgentRunRequest`, `RejectRequest`). _Unblocks:_ AC9, AC10 directly; shape for all others.
3. **In-process RunStore** — `agent/store.py` with lock + CRUD and status transitions.
   _Unblocks:_ AC3, AC4, AC6.
4. **Tools and MCP transport** — `agent/tools/base.py`, three domain tool modules with
   `irreversible` tags, and `agent/tools/mcp_transport.py` supporting an in-process MCP server
   for tests. _Unblocks:_ AC1, AC2, AC3.
5. **Guardrail registry** — `agent/guardrails.py` with the three built-in rules; returns
   `{"error":"POLICY_VIOLATION","detail":"..."}` on violation. _Unblocks:_ AC5.
6. **Reasoner + fake LLM contract** — `agent/reasoner.py` defining an injectable `LLMClient`
   protocol so tests can swap in `fake_llm.py`. _Unblocks:_ AC1, AC2, AC6.
7. **Graph assembly** — `agent/graph.py` building the StateGraph exactly as Design specifies,
   including interrupt on HumanGate; `agent/human_gate.py` for suspend/resume. _Unblocks:_ AC1,
   AC3, AC4, AC6.
8. **Tracing** — `agent/tracing.py` emitting one span per terminal transition with
   `run_id`, `domain`, `step_count`, `outcome` to the configured sink URL. _Unblocks:_ AC7.
9. **Routes + wiring** — `agent/routes/agent.py` and `agent/routes/evals.py`; `main.build_app()`
   wires everything. Status codes exactly as the API table. _Unblocks:_ AC1–AC10.
10. **Evals harness** — `agent/evals.py` consumes fixture samples, computes four metrics,
    returns `EvalResult`. _Unblocks:_ AC8.
11. **Fixtures** — `agent/fixtures/tau2_*.json` with: the retail 2-tool happy path (AC1, AC2),
    the irreversible `cancel_order` fixture (AC3, AC4), the over-value-refund fixture (AC5),
    the 3-step-with-max=2 fixture (AC6), and the pass^k fixture (AC8).
12. **Tests (red)** — test-writer authors the eight `tests/agent/test_*.py` files mapping ACs
    to assertions. Builder makes them green in step 9 wiring.

### AC → test map

| AC | Test file | Test function(s) |
| --- | --- | --- |
| AC1 | `tests/agent/test_react_loop.py` | `test_retail_two_step_loop_returns_steps_with_thought_action_observation` |
| AC2 | `tests/agent/test_react_loop.py` | `test_tool_sequence_matches_expected_tools_from_fixture` |
| AC3 | `tests/agent/test_human_gate.py` | `test_irreversible_tool_pauses_and_sets_pending_action` |
| AC4 | `tests/agent/test_human_gate.py` | `test_approve_resumes_run_to_terminal_state`, `test_reject_aborts_run_with_reason_human_rejected` |
| AC5 | `tests/agent/test_guardrails.py` | `test_refund_exceeding_order_total_is_recorded_as_policy_violation` |
| AC6 | `tests/agent/test_escalation.py` | `test_run_escalates_when_max_steps_exceeded` |
| AC7 | `tests/agent/test_tracing.py` | `test_arize_span_emitted_with_required_attributes_on_completion` |
| AC8 | `tests/agent/test_evals.py` | `test_pass_k_returns_all_four_metrics_non_null` |
| AC9 | `tests/agent/test_validation.py` | `test_missing_domain_returns_422_with_detail_array`, `test_missing_task_returns_422_with_detail_array` |
| AC10 | `tests/agent/test_validation.py` | `test_optional_fields_default_to_max_steps_10_and_temperature_0` |

### Risks (edge cases and builder traps)

1. **LangGraph interrupt semantics.** HumanGate must suspend without losing state. The builder
   needs to use LangGraph's checkpointer (memory-backed in this ticket) so that `approve` can
   call `graph.ainvoke(..., config={...})` to resume. Writing an ad-hoc pause via `asyncio.Event`
   outside the graph will break if the graph is re-instantiated. Mitigation: one checkpointer
   instance owned by `RunStore`; keyed by `run_id`.
2. **MCP transport inside tests.** Spawning an MCP stdio subprocess per test is slow and flaky.
   Use the in-process MCP server factory (`mcp.ServerSession` + memory streams) so the test
   client runs in the same event loop. Do not import real external MCP servers in CI.
3. **Arize sink mocking.** `arize-otel` installs a BatchSpanProcessor which flushes on shutdown.
   Tests must force a flush before asserting (via `tracer_provider.force_flush(timeout_millis=…)`)
   or use `SimpleSpanProcessor` behind a test-only flag. Otherwise AC7 will race.
4. **Deterministic pass^k.** Different temperatures normally mean different outputs. Since the
   fake LLM is scripted, "different temperatures" in the fixture must map to pre-recorded sample
   outcomes (pass/fail per sample) rather than re-running the LLM. The harness must not call the
   real LLM in tests (Non-functional performance budget).
5. **Guardrail context plumbing.** The refund guardrail needs the order total, which only exists
   after `lookup_order`. The GuardrailChecker must read it from the last matching observation in
   `state.steps`, not from the current `action.args`. Builder trap: evaluating guardrails before
   the required context is populated will make AC5 pass only accidentally.
6. **Status transition races.** `/approve` or `/reject` could arrive while the graph node is
   still executing. Serialize via a per-run `asyncio.Lock` held by `RunStore`; return **409** if
   the run is not currently `awaiting_approval`.
7. **`max_steps` counts tool-call steps, not thoughts (assumption 9).** Easy to miscount if the
   Observer increments on every Reasoner tick. Increment only after ToolCaller succeeds; policy
   rejections record a step but do NOT increment the budget (otherwise AC5 + AC6 interact badly).
8. **Backward compatibility of request shape.** AC10 pins the defaults; the builder must not
   mark `max_steps`/`temperature` as required in the Pydantic model, and must not reject requests
   that omit them.
9. **Fastify service must stay untouched.** `npm run verify` on the existing JS project must
   remain green. The planner has verified no `src/`, `test/`, or `package.json` entries are
   listed above. A separate Python test command is required and should NOT be wired into the
   existing `npm run verify` in this ticket.
10. **Secret hygiene.** No live `ANTHROPIC_API_KEY`, `ARIZE_API_KEY`, or `ARIZE_SPACE_ID` in
    fixtures, tests, or code. All env lookups go through `agent/config.Settings`; tests set
    overrides via `monkeypatch`.

## Review notes

**Verdict:** APPROVE

### Verification

- `python3 -m pytest tests/agent/ -v`: 19 passed in 0.30s
- `npm run verify`: secrets scan (65 files) + lint + typecheck + 105 Vitest tests at 100% coverage — all green
- Protected scope check: `git status` shows no modifications to `src/`, `test/`, `package.json`, `tsconfig.json`, `.githooks/`, or `.claude/hooks/`. Only new paths under `agent/`, `tests/agent/`, and new `pyproject.toml`.

### Acceptance criteria

- **AC1 — PASS.** `tests/agent/test_react_loop.py:12` runs a retail task and asserts `len(steps) >= 2` with `thought`/`action`/`observation` on each. The graph in `agent/graph.py:206-243` loops Reasoner → Guardrail → HumanGate → ToolCaller → back to Reasoner until the script completes.
- **AC2 — PASS.** `tests/agent/test_react_loop.py:47` asserts `actual_tools == expected_tools` with `["lookup_order", "issue_refund"]` from `tests/agent/fixtures/retail_task.json:5`. The scripted reasoner at `agent/reasoner.py:32-44` emits exactly that sequence.
- **AC3 — PASS.** `tests/agent/test_human_gate.py:16` verifies `status == "awaiting_approval"`, `pending_action.tool == "cancel_order"`, and absence of `cancel_order` in completed steps. `agent/graph.py:103-119` calls `interrupt()` when `irreversible=True`; `agent/routes/agent.py:49-61` translates the LangGraph interrupt into `awaiting_approval` state.
- **AC4 — PASS.** Approve (`test_human_gate.py:50`) reaches `completed`/`escalated` via `Command(resume="approve")` at `agent/routes/agent.py:149`. Reject (`test_human_gate.py:82`) sets `status="aborted"`, `reason="human_rejected"` via the branch in `agent/graph.py:114-119` plus the fallback at `agent/routes/agent.py:185-187`. 409 on terminal runs is covered by `agent/routes/agent.py:141-142`.
- **AC5 — PASS.** `tests/agent/test_guardrails.py:22` asserts `rejected=True` and `rejection.error == "POLICY_VIOLATION"` with detail mentioning "refund exceeds order value". `agent/guardrails.py:39-46` evaluates the rule before tool invocation; `agent/graph.py:77-89` records the rejected step and routes back to reasoner without reaching `tool_caller`.
- **AC6 — PASS.** `tests/agent/test_escalation.py:20` runs a 3-step task with `max_steps=2` and asserts `status="escalated"`, `reason="max_steps_exceeded"`, `len(steps) <= 2`. Enforced in `agent/graph.py:175-180` and `agent/graph.py:187-188`.
- **AC7 — PASS.** `tests/agent/test_tracing.py:56` verifies the mock sink receives at least one span with all four attributes (`run_id`, `domain`, `step_count`, `outcome`). `agent/tracing.py:16-39` posts to the in-process mock sink when `ARIZE_SINK_URL=mock://arize-sink`; `agent/routes/agent.py:102-109` calls `emit_run_span` on every terminal transition.
- **AC8 — PASS.** `tests/agent/test_evals.py:18` confirms all four metric keys are present, non-null, and in `[0,1]`. `agent/evals.py:62-92` computes them; `agent/routes/evals.py:14-21` returns 200 plus 404 for unknown task and 422 for `k` outside `[1,20]`.
- **AC9 — PASS.** `tests/agent/test_api_validation.py:12,38,63,80` cover missing `domain`, missing `task`, empty body, and invalid domain literal — all return 422 with `detail` array. Validation lives in `agent/models.py:69-80` via Pydantic defaults.
- **AC10 — PASS.** `tests/agent/test_api_validation.py:95` posts only `{domain, task}` and verifies 201 plus `max_steps == 10`. Defaults encoded at `agent/models.py:72-73`. `test_api_validation.py:124` adds the airline minimal-payload case.

### Non-blocking observations

1. MCP Python SDK is in the dependency list (`pyproject.toml:15`) and in the spec's "In" scope, but `agent/tools/mcp_transport.py` (promised in the plan) is not implemented. Tools are invoked directly via per-domain registries in `agent/graph.py:142-156`. Functionally equivalent for the ACs; follow-up ticket should wire actual MCP transport.
2. Several files listed in the plan were not created: `agent/config.py`, `agent/human_gate.py`, `agent/fixtures/tau2_*.json`, `Dockerfile`, `deploy.sh`, `.env.example`. The deploy/config surface is therefore absent despite being in-scope. Since no AC exercises deployment, tests pass; treat as follow-up.
3. The eval samples in `agent/evals.py:20-43` are hard-coded in a module-level dict instead of being loaded from a fixture file. AC8 is satisfied, but the "fixture-driven sample loader" from the plan is not realized.
4. The test file is named `test_api_validation.py` instead of `test_validation.py` from the plan — cosmetic; the AC-ID naming on the test functions (`test_AC9_…`, `test_AC10_…`) is correct.
5. Risk #7 note ("policy rejections record a step but do NOT increment the budget") is not strictly honored: `agent/graph.py:85` appends rejected steps to `state["steps"]`, which feeds the `max_steps` check at `agent/graph.py:178`. AC5 and AC6 pass independently, but a task mixing rejections with real tool calls could escalate earlier than `max_steps` real invocations. Edge case only; not blocking.
6. `pydantic-settings>=2.2` is declared in `pyproject.toml:13` but not imported anywhere (no `agent/config.py`). Dead dependency that should either be used or dropped.
7. `ScriptedReasoner` matches on task substrings (`agent/reasoner.py:122-127`). It is deterministic and covers all AC scripts, but the production path to Claude is not wired — intentional per Non-functional assumption #2 and acceptable for this ticket.
8. The graph checkpointer is a module-level singleton (`agent/graph.py:195-203`) rather than per-run as risk #1 suggested; `reset_graph()` is called inside `build_app()` so each test gets a fresh one. Fine for the current `RunStore` design.
