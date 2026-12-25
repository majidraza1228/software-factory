# TASK-006: Developer Guide — Evaluator-Optimizer Loop

## Why this project

Vague task descriptions ("fix the login bug") slow down planning and estimation. This feature
demonstrates **Pattern 4: Evaluator-Optimizer Loop** from the AI Agent Architecture Blueprint —
a production pattern where one LLM generates output and a second LLM evaluates it against
rubrics, looping until quality gates pass or a retry cap is hit. For a recruiter or senior
engineer reviewing this portfolio, it shows: structured LLM output via tool use, multi-turn
feedback loops with controlled retries, and a testable, auditable quality gate — the key
distinction between demo code and production AI.

---

## Technical capabilities

| Capability | What it means in practice |
|---|---|
| Evaluator-Optimizer loop | Generator → Evaluator → retry cycle with a tollbooth cap |
| Structured LLM output | Anthropic tool use enforces `title`, `description`, `acceptance_criteria`, `scores` JSON shapes |
| Retry cap (tollbooth) | `max_iterations` (1–5) prevents runaway LLM costs; best output always returned |
| Feedback-driven revision | Evaluator reasoning injected into the next generator prompt, not just scores |
| Pydantic validation | FastAPI rejects malformed requests before any LLM call is made |
| Fully mocked test suite | `anthropic.Anthropic` patched at module level; zero live API calls in CI |

---

## Technical concepts implemented

### 1. Evaluator-Optimizer Loop

The core pattern from Blueprint Pattern 4. A generator LLM produces a structured draft; an
evaluator LLM scores it on three axes (clarity, actionability, testability, each 1–5). If any
score is below 3, the evaluator's reasoning is added to the generator's context and the loop
retries. The loop exits when all scores pass or `max_iterations` is reached.

Implemented in: `agent/refine.py` — `EvaluatorOptimizerLoop` class.

### 2. Structured output via Anthropic tool use

Both the generator and evaluator are constrained to return JSON by declaring a tool schema and
forcing `tool_choice={"type":"tool","name":"..."}`. This eliminates free-text parsing and makes
output shapes assertable in tests.

Implemented in: `agent/refine.py` + `agent/prompts.py` (tool schemas).

### 3. Pydantic request/response models

FastAPI uses `RefineInput` to validate the request body before any LLM call. `max_iterations`
is bounded to 1–5 at the model layer. `RefineResponse` enforces the 200 response shape.

Implemented in: `agent/refine.py` — `RefineInput`, `RefineResponse`.

### 4. Tollbooth gate

The retry counter is compared against `max_iterations` after each evaluator call. When the cap
is reached the loop exits unconditionally and sets `passed: false`. The best output from the
final iteration is always returned (never an empty or error response).

Implemented in: `agent/refine.py` — `EvaluatorOptimizerLoop._run()`.

---

## Quick start

```bash
git clone <repo-url>
cd software-factory

# Start the agent service (TASK-005 prerequisite)
cd agent-service          # or wherever the FastAPI app lives after TASK-005
cp .env.example .env      # add ANTHROPIC_API_KEY
pip install -r requirements.txt
uvicorn main:app --port 8000 --reload

# Try the endpoint
curl -s -X POST http://localhost:8000/agent/refine \
  -H "Content-Type: application/json" \
  -d '{"raw_description": "Fix the login bug", "max_iterations": 3}' | jq .
```

---

## Running tests

```bash
pytest tests/test_refine.py -v
```

A passing run looks like:

```
tests/test_refine.py::test_single_pass_success PASSED
tests/test_refine.py::test_retry_on_failed_evaluation PASSED
tests/test_refine.py::test_tollbooth_cap_returns_passed_false PASSED
tests/test_refine.py::test_response_shape PASSED
tests/test_refine.py::test_validation_missing_raw_description PASSED
tests/test_refine.py::test_validation_max_iterations_out_of_range PASSED
tests/test_refine.py::test_existing_agent_run_unaffected PASSED
```

---

## Adding a new evaluation axis

To add a fourth scoring axis (e.g., `specificity`):

1. Add `specificity: int` to the evaluator tool schema in `agent/prompts.py`.
2. Add `specificity: int` to the `Scores` Pydantic model in `agent/refine.py`.
3. Update `_all_pass()` to include `specificity >= THRESHOLD`.
4. Add or update test fixtures in `tests/test_refine.py` to include the new field.

The generator prompt and loop logic are unaffected.

---

## Deployment

```bash
# Build
docker build -t agent-service:latest .

# Run
docker run -p 8000:8000 \
  -e ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY \
  agent-service:latest

# Cloud Run
gcloud run deploy agent-service \
  --image gcr.io/<project>/agent-service:latest \
  --set-env-vars ANTHROPIC_API_KEY=$ANTHROPIC_API_KEY \
  --port 8000
```

---

## Debugging — common issues

| Symptom | Likely cause | Fix |
|---|---|---|
| 422 on valid request | `raw_description` key typo or wrong `Content-Type` | Add `-H "Content-Type: application/json"` |
| Loop always hits cap | Evaluator prompt too strict or threshold set to 5 | Lower `PASS_THRESHOLD` constant or tune evaluator prompt |
| `KeyError` on scores | LLM returned unexpected tool schema | Check `agent/prompts.py` evaluator tool schema matches `Scores` model |
| Test fails with live API call | Anthropic client not patched | Ensure `conftest.py` patches `agent.refine.anthropic.Anthropic` before import |
| `iterations` always 1 in tests | Mock sequence too short | Provide at least `max_iterations` mock responses in the failing fixture |
