---
id: TASK-006
title: Evaluator-Optimizer loop for AI-powered task refinement
status: ready
owner: majidraza1228
---

# TASK-006: Evaluator-Optimizer loop for AI-powered task refinement

## Problem

Engineers often write vague, untestable task descriptions ("fix the login bug", "improve
performance"). Reviewers must then ask clarifying questions in a back-and-forth that slows
planning. The Evaluator-Optimizer pattern — Pattern 4 from the AI Agent Architecture Blueprint —
solves this by running a generator/evaluator feedback loop: the LLM drafts a structured task,
a second LLM evaluates it against quality criteria, and the loop retries until the description
passes or a retry cap is hit. Without this, every low-quality description becomes a manual
rework conversation. This ticket proves the pattern works in production by adding it to the
Python/FastAPI agent service from TASK-005.

## Scope

- **In:**
  - New endpoint `POST /agent/refine` on the existing FastAPI service (port 8000)
  - Generator call: Claude produces `{ title, description, acceptance_criteria[] }` from a raw description
  - Evaluator call: Claude scores each output on three axes — clarity, actionability, testability —
    each integer 1–5; produces structured JSON via tool use
  - Retry loop: if any score is below the passing threshold (3), feed the evaluator's reasoning
    back to the generator and iterate; cap at `max_iterations` (default 3, range 1–5)
  - Tollbooth gate: once all scores ≥ 3 OR cap is reached, return the best output seen
  - Response includes final `title`, `description`, `acceptance_criteria`, `scores`, `iterations`
    count, and a `passed` boolean
  - Both LLM roles use `claude-sonnet-4-6`; structured output via tool use
  - Tests in `tests/test_refine.py` using `pytest` + `httpx.AsyncClient(app=app)` with mocked
    Anthropic SDK calls

- **Out:**
  - Saving the refined output back to the Fastify task-tracking API (port 3000)
  - UI or interactive editor
  - Routing or classification of the refined task (separate pattern, separate ticket)
  - Support for multiple LLM providers
  - Streaming responses
  - Parallelising the evaluator across multiple criteria simultaneously (keep it sequential here)
  - Modifying any existing TASK-005 endpoints or tests

## Acceptance criteria

Each AC is testable with `pytest` + `httpx.AsyncClient(app=app)` using mocked Anthropic
SDK calls; no live API calls in CI.

- [ ] **AC1 — Single-pass success returns iterations=1 and passed=true:**
  Given a mock sequence where the evaluator returns `{ clarity: 4, actionability: 4, testability: 4 }`
  on the first call, when `POST /agent/refine {"raw_description": "Add dark mode toggle"}` is
  called, then the response is 200 with `iterations: 1`, `passed: true`, and all three scores ≥ 3.

- [ ] **AC2 — Failed evaluation triggers a revision:**
  Given a mock sequence where the first evaluator call returns `{ clarity: 2, actionability: 4,
  testability: 4 }` (clarity below threshold) and the second evaluator call returns
  `{ clarity: 4, actionability: 4, testability: 4 }`, when the endpoint is called with default
  `max_iterations`, then the response has `iterations: 2`, `passed: true`, and the generator was
  called twice (verifiable via mock call counts on the Anthropic client fixture).

- [ ] **AC3 — Tollbooth cap stops the loop and returns passed=false:**
  Given a mock sequence where every evaluator call returns `{ clarity: 2, actionability: 2,
  testability: 2 }` (all below threshold) and `max_iterations: 2`, when the endpoint is called,
  then the response is 200 with `iterations: 2`, `passed: false`, and all three scores reflect the
  final evaluator result (not an empty or error response).

- [ ] **AC4 — Response always contains the full structured shape:**
  Given any valid request, when the endpoint responds with 200, then the body always contains
  exactly the keys `title` (string), `description` (string), `acceptance_criteria` (array of
  strings, length ≥ 1), `scores` (object with integer keys `clarity`, `actionability`,
  `testability` each in range 1–5), `iterations` (int ≥ 1), and `passed` (bool); no extra
  top-level keys are present.

- [ ] **AC5 — Validation rejects malformed requests:**
  Given a request body missing `raw_description`, when submitted, then the response is 422 with
  a `detail` array naming the missing field. Given a request with `max_iterations: 0` or
  `max_iterations: 6`, when submitted, then the response is 422 with a `detail` array.

- [ ] **AC6 — Existing TASK-005 endpoints are unaffected:**
  Given the `POST /agent/run` endpoint from TASK-005, when called with a valid retail fixture,
  then the response is 201 with `run_id` and `status: "running"`; none of its existing tests
  are modified or removed.

## API / interface changes

**Single new endpoint on the existing FastAPI service (port 8000). No changes to port 3000.**

```
POST /agent/refine
  Request:  { raw_description: string,
               max_iterations?: int   (default 3, min 1, max 5) }
  Response 200:
    {
      "title":               string,
      "description":         string,
      "acceptance_criteria": string[],
      "scores": {
        "clarity":      int,   // 1–5
        "actionability":int,   // 1–5
        "testability":  int    // 1–5
      },
      "iterations": int,      // how many generator/evaluator cycles ran (≥ 1)
      "passed":     bool      // true iff all scores ≥ 3 at termination
    }
  Response 422: { "detail": [ { "loc": [...], "msg": string, "type": string } ] }
```

The error shape matches FastAPI's default Pydantic validation error format, consistent with
existing TASK-005 validation responses.

## Non-functional

- **Performance:** All tests must complete in under 20 s with mocked LLM calls; no live network
  calls in CI.
- **New dependencies:** None. The Anthropic Python SDK (`anthropic`) is already installed by
  TASK-005. `pytest` and `pytest-asyncio` are already in the dev requirements.
- **Security:** `ANTHROPIC_API_KEY` read from environment; mocked in tests; not logged or
  returned in responses.
- **Backward compat:** No existing endpoint, model, or test from TASK-005 may be changed. The
  TASK-006 implementation lives in a new module (e.g., `agent/refine.py`) and a new router
  registered alongside the existing ones.
- **LLM calls are mocked in tests:** The `anthropic.Anthropic` client is patched at the module
  level in the test fixture; each mock call returns a pre-defined tool-use message.

### Assumptions

1. `claude-sonnet-4-6` is used for both the generator and evaluator roles; swapping models is
   out of scope.
2. Structured LLM output is obtained via Anthropic tool use (not free-text parsing); the tool
   schema is defined in `agent/refine.py`.
3. The passing threshold is a fixed constant (score ≥ 3 on all three axes); no runtime
   configuration of the threshold is required.
4. Max iterations is capped at 5 in the Pydantic model to bound cost; the golden rule from the
   blueprint ("build a workflow whenever possible, escalate only when necessary") informs this cap.
5. The evaluator receives the full current draft plus the previous evaluator reasoning on each
   retry (not just the score); this is the minimal feedback needed to drive improvement.
6. Run state is in-process (no database); each request is stateless end-to-end.
7. The service is assumed to run as a single process; concurrency safety of the in-process mock
   store from TASK-005 is out of scope for TASK-006 as well.
8. `acceptance_criteria` returned by the generator is a flat array of strings, not a structured
   object; formatting (Given/When/Then) is left to the LLM prompt.
9. The endpoint is synchronous FastAPI (not `async def`) if the Anthropic client is called
   synchronously; the team may choose `async def` with `AsyncAnthropic` without changing the spec.

## Design

_Filled in by the `planner` agent (Design stage): data model and type changes, API contract,
validation rules, error cases, and alternatives considered._

## Implementation plan

_Filled in by the `planner` agent (Plan stage): files to touch, ordered steps, AC-to-test map, risks._

## Review notes

_Filled in by the `reviewer` agent: verdict and findings._
