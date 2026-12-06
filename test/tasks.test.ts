import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import type { Task } from "../src/tasks/schema.js";

let app: FastifyInstance;

beforeEach(() => {
  app = buildApp();
});

afterEach(async () => {
  await app.close();
});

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
