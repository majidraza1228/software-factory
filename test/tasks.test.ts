import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import type { Task, TaskStatus } from "../src/tasks/schema.js";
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

interface ListResponse {
  data: Task[];
  meta: { total: number; limit: number; offset: number };
}

/** A clock that advances one second per call, so createdAt ordering is deterministic. */
function advancingClock(start = Date.UTC(2026, 0, 1)): () => Date {
  let tick = 0;
  return () => new Date(start + 1000 * tick++);
}

async function createTaskWithStatus(title: string, status: TaskStatus): Promise<Task> {
  const task = await createTask(title);
  if (status === "todo") return task;
  const res = await app.inject({ method: "PATCH", url: `/tasks/${task.id}`, payload: { status } });
  return res.json<Task>();
}

async function listTasks(query = ""): Promise<{ statusCode: number; body: ListResponse }> {
  const res = await app.inject({ method: "GET", url: query ? `/tasks?${query}` : "/tasks" });
  return { statusCode: res.statusCode, body: res.json<ListResponse>() };
}

function titles(body: ListResponse): string[] {
  return body.data.map((t) => t.title);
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
  beforeEach(async () => {
    await app.close();
    app = buildApp({ store: new TaskStore(advancingClock()) });
  });

  it("lists tasks in creation order", async () => {
    await createTask("first");
    await createTask("second");
    const res = await app.inject({ method: "GET", url: "/tasks" });
    expect(res.json<{ data: Task[] }>().data.map((t) => t.title)).toEqual(["first", "second"]);
  });

  it("AC1: filters by a single status", async () => {
    await createTaskWithStatus("a todo", "todo");
    await createTaskWithStatus("b progress", "in_progress");
    await createTaskWithStatus("c done", "done");
    await createTaskWithStatus("d todo", "todo");

    const { statusCode, body } = await listTasks("status=todo");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["a todo", "d todo"]);
    expect(body.data.every((t) => t.status === "todo")).toBe(true);
  });

  it("AC1: filters by comma-separated statuses", async () => {
    await createTaskWithStatus("a todo", "todo");
    await createTaskWithStatus("b progress", "in_progress");
    await createTaskWithStatus("c done", "done");

    const { statusCode, body } = await listTasks("status=todo,in_progress");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["a todo", "b progress"]);
  });

  it("AC2: filters by case-insensitive title substring (q)", async () => {
    await createTask("Weekly REPORT");
    await createTask("Fix bug");
    await createTask("report draft");
    await createTask("Reporting pipeline");

    const { statusCode, body } = await listTasks("q=report");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["Weekly REPORT", "report draft", "Reporting pipeline"]);
    expect(body.meta.total).toBe(3);
  });

  it("AC2: treats an empty q as no filter", async () => {
    await createTask("one");
    await createTask("two");

    const { statusCode, body } = await listTasks("q=");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["one", "two"]);
  });

  it("AC3: sorts by -createdAt (newest first)", async () => {
    await createTask("first");
    await createTask("second");
    await createTask("third");

    const { statusCode, body } = await listTasks("sort=-createdAt");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["third", "second", "first"]);
  });

  it("AC3: sorts by explicit createdAt (oldest first)", async () => {
    await createTask("first");
    await createTask("second");

    const { body } = await listTasks("sort=createdAt");
    expect(titles(body)).toEqual(["first", "second"]);
  });

  it("AC3: sorts by title and -title case-insensitively", async () => {
    await createTask("banana");
    await createTask("Cherry");
    await createTask("apple");
    await createTask("Banana split");

    const asc = await listTasks("sort=title");
    expect(asc.statusCode).toBe(200);
    expect(titles(asc.body)).toEqual(["apple", "banana", "Banana split", "Cherry"]);

    const desc = await listTasks("sort=-title");
    expect(desc.statusCode).toBe(200);
    expect(titles(desc.body)).toEqual(["Cherry", "Banana split", "banana", "apple"]);
  });

  it("AC4: pages with limit and offset after filtering and sorting", async () => {
    for (let i = 1; i <= 6; i++) {
      await createTaskWithStatus(`task ${i}`, i % 2 === 0 ? "done" : "todo");
    }
    // todo tasks: 1, 3, 5 -> newest first: 5, 3, 1
    const { statusCode, body } = await listTasks("status=todo&sort=-createdAt&limit=2&offset=1");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["task 3", "task 1"]);
    expect(body.meta).toEqual({ total: 3, limit: 2, offset: 1 });
  });

  it("AC4: returns an empty page when offset is beyond total", async () => {
    await createTask("only");

    const { statusCode, body } = await listTasks("offset=5");
    expect(statusCode).toBe(200);
    expect(body.data).toEqual([]);
    expect(body.meta).toEqual({ total: 1, limit: 20, offset: 5 });
  });

  it("AC4: defaults limit to 20 and offset to 0", async () => {
    for (let i = 1; i <= 22; i++) await createTask(`task ${i}`);

    const { body } = await listTasks("q=task");
    expect(body.data).toHaveLength(20);
    expect(body.meta).toEqual({ total: 22, limit: 20, offset: 0 });
  });

  it("AC4: accepts limit=100 and limit=1 boundaries", async () => {
    for (let i = 1; i <= 3; i++) await createTask(`task ${i}`);

    const max = await listTasks("limit=100");
    expect(max.statusCode).toBe(200);
    expect(max.body.data).toHaveLength(3);
    expect(max.body.meta.limit).toBe(100);

    const min = await listTasks("limit=1");
    expect(min.statusCode).toBe(200);
    expect(titles(min.body)).toEqual(["task 1"]);
    expect(min.body.meta.limit).toBe(1);
  });

  it("AC5: returns meta.total as the filtered count before paging", async () => {
    await createTaskWithStatus("a", "todo");
    await createTaskWithStatus("b", "done");
    await createTaskWithStatus("c", "todo");
    await createTaskWithStatus("d", "todo");

    const { statusCode, body } = await listTasks("status=todo&limit=2");
    expect(statusCode).toBe(200);
    expect(Object.keys(body).sort()).toEqual(["data", "meta"]);
    expect(body.data).toHaveLength(2);
    expect(body.meta).toEqual({ total: 3, limit: 2, offset: 0 });
    const first = body.data[0];
    expect(first).toMatchObject({ title: "a", description: "", status: "todo" });
    expect(Object.keys(first ?? {}).sort()).toEqual(
      ["createdAt", "description", "id", "status", "title", "updatedAt"],
    );
  });

  it.each([
    { query: "status=bogus" },
    { query: "status=todo,bogus" },
    { query: "sort=priority" },
    { query: "limit=0" },
    { query: "limit=101" },
    { query: "offset=-1" },
    { query: "limit=abc" },
    { query: "limit=" },
    { query: "limit=1.5" },
  ])("AC6: rejects invalid query values ($query)", async ({ query }) => {
    await createTask("x");
    const res = await app.inject({ method: "GET", url: `/tasks?${query}` });
    expect(res.statusCode).toBe(400);
    const body = res.json<{ error: string; issues: unknown }>();
    expect(Object.keys(body).sort()).toEqual(["error", "issues"]);
    expect(body.error).toBe("ValidationError");
    expect(Array.isArray(body.issues)).toBe(true);
    expect((body.issues as unknown[]).length).toBeGreaterThan(0);
  });

  it("AC7: with no params returns the first 20 oldest-first and meta { total, limit: 20, offset: 0 }", async () => {
    for (let i = 1; i <= 25; i++) await createTask(`task ${i}`);

    const { statusCode, body } = await listTasks();
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(Array.from({ length: 20 }, (_, i) => `task ${i + 1}`));
    expect(body.meta).toEqual({ total: 25, limit: 20, offset: 0 });
  });

  it("AC7: ignores unknown query parameters", async () => {
    await createTask("first");
    await createTask("second");

    const { statusCode, body } = await listTasks("foo=bar");
    expect(statusCode).toBe(200);
    expect(titles(body)).toEqual(["first", "second"]);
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
