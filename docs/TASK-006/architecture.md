# TASK-006: Architecture — Evaluator-Optimizer Loop

## System overview

The `/agent/refine` endpoint extends the Python/FastAPI agent service (port 8000) introduced in
TASK-005. It implements **Pattern 4: Evaluator-Optimizer Loop** from the AI Agent Architecture
Blueprint. A caller submits a raw task description; the service runs a feedback loop where a
**Generator** LLM drafts a structured task and an **Evaluator** LLM scores it on three axes
(clarity, actionability, testability). If any score falls below the passing threshold (3/5), the
evaluator's reasoning is fed back to the generator for a revised draft. The loop terminates when
all scores pass or the `max_iterations` cap is reached (default 3, max 5). The best output seen
is always returned, along with the final scores, the number of iterations run, and a `passed` flag.

---

## Component diagram

```mermaid
flowchart TD
    Client([HTTP Client]) -->|POST /agent/refine| RefineRouter[refine.py router]
    RefineRouter -->|validate Pydantic model| RefineInput[RefineInput model]
    RefineInput -->|raw_description + max_iterations| RefineLoop[EvaluatorOptimizerLoop]

    RefineLoop -->|build generator prompt| Generator[Generator — claude-sonnet-4-6]
    Generator -->|tool-use JSON| Draft[Structured Draft\ntitle · description · acceptance_criteria]
    Draft --> Evaluator[Evaluator — claude-sonnet-4-6]
    Evaluator -->|tool-use JSON| Scores[Scores\nclarity · actionability · testability]

    Scores -->|all ≥ 3?| Gate{Tollbooth Gate}
    Gate -->|PASS| Response[RefineResponse]
    Gate -->|FAIL + iterations < max| RefineLoop
    Gate -->|FAIL + iterations == max| Response

    Response -->|200 JSON| Client
```

---

## API reference

### `POST /agent/refine`

**Request body**

| Field | Type | Required | Default | Constraints |
|---|---|---|---|---|
| `raw_description` | string | Yes | — | non-empty |
| `max_iterations` | int | No | 3 | 1 – 5 |

**Response 200**

```json
{
  "title": "Add dark mode toggle to user settings",
  "description": "Users need a persistent dark mode toggle so the UI matches their OS preference.",
  "acceptance_criteria": [
    "Given a user on the settings page, when they toggle dark mode, then the UI switches immediately.",
    "Given a user who enabled dark mode, when they reload the page, then dark mode is still active."
  ],
  "scores": {
    "clarity": 4,
    "actionability": 4,
    "testability": 5
  },
  "iterations": 2,
  "passed": true
}
```

**Response 422** — Pydantic validation error (missing `raw_description`, `max_iterations` out of range)

```json
{
  "detail": [
    { "loc": ["body", "raw_description"], "msg": "field required", "type": "value_error.missing" }
  ]
}
```

---

## Data flow (happy path, 2-iteration example)

```
Client                    RefineRouter          Generator LLM       Evaluator LLM
  |                           |                      |                    |
  |-- POST /agent/refine ----->|                      |                    |
  |                           |-- validate input      |                    |
  |                           |-- iteration 1 ------->|                    |
  |                           |                       |-- tool-use call    |
  |                           |<-- Draft v1 ----------|                    |
  |                           |-- evaluate Draft v1 ---------------------->|
  |                           |                                            |-- tool-use call
  |                           |<-- Scores: clarity=2, action=4, test=4 ---|
  |                           |-- scores < 3? YES → retry                 |
  |                           |-- iteration 2 ------->|                    |
  |                           |   (+ evaluator reason)|                    |
  |                           |<-- Draft v2 ----------|                    |
  |                           |-- evaluate Draft v2 ---------------------->|
  |                           |<-- Scores: clarity=4, action=4, test=4 ---|
  |                           |-- scores ≥ 3? YES → PASS                  |
  |<-- 200 { passed:true, iterations:2, ... } ---|
```

---

## Component responsibilities

**`agent/refine.py`** — Contains the `RefineInput` Pydantic model (validates `raw_description`
and `max_iterations`), the `RefineResponse` Pydantic model, the `EvaluatorOptimizerLoop` class
that owns the generator/evaluator conversation state, and the FastAPI router that registers
`POST /agent/refine`. The loop logic (prompt construction, threshold check, retry) lives here.

**`agent/prompts.py`** (new or extended) — Stores the system prompts for the generator and
evaluator roles, and the tool schemas used for structured output. Keeping prompts in a separate
module makes them easy to review and tune without touching loop logic.

**`tests/test_refine.py`** — Pytest module that patches `anthropic.Anthropic` at import time,
defines fixtures for passing/failing/tollbooth mock sequences, and verifies every acceptance
criterion via `httpx.AsyncClient(app=app)`.
