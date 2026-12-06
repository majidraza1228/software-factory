import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import type { Task } from "../src/tasks/schema.js";
import { TaskStore } from "../src/tasks/store.js";

let app: FastifyInstance;

beforeEach(() => {
  app = buildApp();
});

afterEach(async () => {
  await app.close();
});

/** Deterministic clock: starts at a fixed epoch and advances by 1s on every call. */
function advancingClock(start = Date.UTC(2026, 0, 1), stepMs = 1000): () => Date {
  let tick = 0;
  return () => new Date(start + stepMs * tick++);
}

async function createTask(title: string): Promise<Task> {
  const res = await app.inject({ method: "POST", url: "/tasks", payload: { title } });
  return res.json<Task>();
}

describe("GET /health", () => {
  it("reports ok", async () => {
    const res = await app.inject({ method: "GET", url: "/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });
});

describe("POST /tasks", () => {
  it("creates a task with defaults", async () => {
    const res = await app.inject({ method: "POST", url: "/tasks", payload: { title: "Write spec" } });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ title: "Write spec", description: "", status: "todo" });
  });

  it("rejects an empty title", async () => {
    const res = await app.inject({ method: "POST", url: "/tasks", payload: { title: "  " } });
    expect(res.statusCode).toBe(400);
    expect(res.json()).toMatchObject({ error: "ValidationError" });
  });
});

describe("GET /tasks", () => {
  it("lists tasks in creation order", async () => {
    await createTask("first");
    await createTask("second");
    const res = await app.inject({ method: "GET", url: "/tasks" });
    expect(res.json<{ data: Task[] }>().data.map((t) => t.title)).toEqual(["first", "second"]);
  });
});

describe("GET /tasks/:id", () => {
  it("returns a task", async () => {
    const task = await createTask("find me");
    const res = await app.inject({ method: "GET", url: `/tasks/${task.id}` });
    expect(res.json()).toEqual(task);
  });

  it("returns 404 for an unknown id", async () => {
    const res = await app.inject({ method: "GET", url: "/tasks/nope" });
    expect(res.statusCode).toBe(404);
  });
});

describe("PATCH /tasks/:id", () => {
  it("updates fields", async () => {
    const task = await createTask("old");
    const res = await app.inject({
      method: "PATCH",
      url: `/tasks/${task.id}`,
      payload: { title: "new", description: "details", status: "in_progress" },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ title: "new", description: "details", status: "in_progress" });
  });

  it("rejects an empty body", async () => {
    const task = await createTask("x");
    const res = await app.inject({ method: "PATCH", url: `/tasks/${task.id}`, payload: {} });
    expect(res.statusCode).toBe(400);
  });

  it("returns 404 for an unknown id", async () => {
    const res = await app.inject({ method: "PATCH", url: "/tasks/nope", payload: { status: "done" } });
    expect(res.statusCode).toBe(404);
  });
});

describe("DELETE /tasks/:id", () => {
  it("deletes a task", async () => {
    const task = await createTask("bye");
    const res = await app.inject({ method: "DELETE", url: `/tasks/${task.id}` });
    expect(res.statusCode).toBe(204);
    const again = await app.inject({ method: "DELETE", url: `/tasks/${task.id}` });
    expect(again.statusCode).toBe(404);
  });
});

// TASK-002: task priorities. Typed locally so these tests compile before `Task` gains `priority`.
type PrioritizedTask = Task & { priority: string };

const TASK_KEYS = ["createdAt", "description", "id", "priority", "status", "title", "updatedAt"];
const INVALID_PRIORITIES: unknown[] = ["urgent", "HIGH", 1, null];

describe("TASK-002: task priorities", () => {
  let papp: FastifyInstance;

  beforeEach(() => {
    papp = buildApp({ store: new TaskStore(advancingClock()) });
  });

  afterEach(async () => {
    await papp.close();
  });

  async function post(payload: Record<string, unknown>): Promise<PrioritizedTask> {
    const res = await papp.inject({ method: "POST", url: "/tasks", payload });
    expect(res.statusCode).toBe(201);
    return res.json<PrioritizedTask>();
  }

  it("AC1: defaults priority to medium when omitted on create", async () => {
    const res = await papp.inject({ method: "POST", url: "/tasks", payload: { title: "no priority" } });
    expect(res.statusCode).toBe(201);
    const body = res.json<PrioritizedTask>();
    expect(Object.keys(body).sort()).toEqual(TASK_KEYS);
    expect(body.priority).toBe("medium");
  });

  it("AC2: creates a task with the given priority", async () => {
    const res = await papp.inject({ method: "POST", url: "/tasks", payload: { title: "urgent", priority: "high" } });
    expect(res.statusCode).toBe(201);
    const body = res.json<PrioritizedTask>();
    expect(Object.keys(body).sort()).toEqual(TASK_KEYS);
    expect(body).toMatchObject({ title: "urgent", priority: "high" });
  });

  it("AC3: PATCH with only priority updates it and bumps updatedAt", async () => {
    const created = await post({ title: "reprioritize", description: "keep me" });
    const res = await papp.inject({ method: "PATCH", url: `/tasks/${created.id}`, payload: { priority: "low" } });
    expect(res.statusCode).toBe(200);
    const updated = res.json<PrioritizedTask>();
    expect(updated.updatedAt).not.toBe(created.updatedAt);
    expect(updated).toEqual({ ...created, priority: "low", updatedAt: updated.updatedAt });
  });

  it("AC4: rejects invalid priority on POST", async () => {
    for (const priority of INVALID_PRIORITIES) {
      const res = await papp.inject({ method: "POST", url: "/tasks", payload: { title: "bad", priority } });
      expect(res.statusCode, `priority=${JSON.stringify(priority)}`).toBe(400);
      const body = res.json<{ error: string; issues: unknown[] }>();
      expect(body.error).toBe("ValidationError");
      expect(Array.isArray(body.issues) && body.issues.length > 0).toBe(true);
    }
    const list = await papp.inject({ method: "GET", url: "/tasks" });
    expect(list.json<{ data: Task[] }>().data).toEqual([]);
  });

  it("AC4: rejects invalid priority on PATCH", async () => {
    const created = await post({ title: "stable", priority: "high" });
    for (const priority of INVALID_PRIORITIES) {
      const res = await papp.inject({ method: "PATCH", url: `/tasks/${created.id}`, payload: { priority } });
      expect(res.statusCode, `priority=${JSON.stringify(priority)}`).toBe(400);
      const body = res.json<{ error: string; issues: unknown[] }>();
      expect(body.error).toBe("ValidationError");
      expect(Array.isArray(body.issues) && body.issues.length > 0).toBe(true);
    }
    const after = await papp.inject({ method: "GET", url: `/tasks/${created.id}` });
    expect(after.json()).toEqual(created);
    expect(after.json<PrioritizedTask>().priority).toBe("high");
  });

  it("AC5: GET /tasks/:id and GET /tasks include priority on every task", async () => {
    const normal = await post({ title: "normal" });
    const high = await post({ title: "important", priority: "high" });

    const one = await papp.inject({ method: "GET", url: `/tasks/${high.id}` });
    expect(one.statusCode).toBe(200);
    expect(one.json<PrioritizedTask>().priority).toBe("high");
    expect(Object.keys(one.json<PrioritizedTask>()).sort()).toEqual(TASK_KEYS);

    const list = await papp.inject({ method: "GET", url: "/tasks" });
    expect(list.statusCode).toBe(200);
    const data = list.json<{ data: PrioritizedTask[] }>().data;
    expect(data).toHaveLength(2);
    for (const task of data) {
      expect(["low", "medium", "high"]).toContain(task.priority);
    }
    expect(data.map((t) => [t.id, t.priority])).toEqual([
      [normal.id, "medium"],
      [high.id, "high"],
    ]);
  });
});
