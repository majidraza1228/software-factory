import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { buildApp } from "../src/app.js";
import { TaskStore } from "../src/tasks/store.js";
import type { Task } from "../src/tasks/schema.js";

/** Task as returned once TASK-003 lands (kept local so this file typechecks before the build). */
type DueTask = Task & { dueDate: string | null; overdue: boolean };

const TASK_KEYS = ["createdAt", "description", "dueDate", "id", "overdue", "status", "title", "updatedAt"];

/** Settable clock: returns a fresh Date each call; `set` moves it to a new ISO instant. */
function testClock(start: string): { now: () => Date; set: (iso: string) => void } {
  let t = new Date(start);
  return {
    now: () => new Date(t.getTime()),
    set: (iso: string) => {
      t = new Date(iso);
    },
  };
}

let app: FastifyInstance;
let clock: ReturnType<typeof testClock>;

beforeEach(() => {
  clock = testClock("2026-12-06T12:00:00Z");
  app = buildApp({ store: new TaskStore(clock.now) });
});

afterEach(async () => {
  await app.close();
});

async function post(payload: Record<string, unknown>) {
  return app.inject({ method: "POST", url: "/tasks", payload });
}

async function patch(id: string, payload: Record<string, unknown>) {
  return app.inject({ method: "PATCH", url: `/tasks/${id}`, payload });
}

async function create(payload: Record<string, unknown>): Promise<DueTask> {
  const res = await post(payload);
  expect(res.statusCode).toBe(201);
  return res.json<DueTask>();
}

async function getOne(id: string): Promise<DueTask> {
  const res = await app.inject({ method: "GET", url: `/tasks/${id}` });
  expect(res.statusCode).toBe(200);
  return res.json<DueTask>();
}

async function listAll(): Promise<DueTask[]> {
  const res = await app.inject({ method: "GET", url: "/tasks" });
  expect(res.statusCode).toBe(200);
  return res.json<{ data: DueTask[] }>().data;
}

const INVALID_DUE_DATES: unknown[] = [
  "2026-13-01",
  "2026-02-30",
  "31-12-2026",
  "2026-12-31T10:00:00Z",
  20261231,
  "",
];

describe("TASK-003: due dates and overdue flag", () => {
  it("AC1: defaults dueDate to null and overdue to false", async () => {
    const task = await create({ title: "no deadline" });
    expect(Object.keys(task).sort()).toEqual(TASK_KEYS);
    expect(task).toEqual({
      id: task.id,
      title: "no deadline",
      description: "",
      status: "todo",
      dueDate: null,
      overdue: false,
      createdAt: "2026-12-06T12:00:00.000Z",
      updatedAt: "2026-12-06T12:00:00.000Z",
    });
  });

  it("AC2: creates a task with a dueDate", async () => {
    const task = await create({ title: "year end", dueDate: "2026-12-31" });
    expect(task.dueDate).toBe("2026-12-31");
    expect(task.overdue).toBe(false);
    expect(Object.keys(task).sort()).toEqual(TASK_KEYS);
  });

  it("AC2: accepts an explicit null dueDate on create", async () => {
    const task = await create({ title: "explicit null", dueDate: null });
    expect(task.dueDate).toBeNull();
    expect(task.overdue).toBe(false);
  });

  it("AC3: patches dueDate to a new date", async () => {
    const task = await create({ title: "move me", dueDate: "2026-12-31" });
    const res = await patch(task.id, { dueDate: "2027-01-15" });
    expect(res.statusCode).toBe(200);
    expect(res.json<DueTask>().dueDate).toBe("2027-01-15");
    expect((await getOne(task.id)).dueDate).toBe("2027-01-15");
  });

  it("AC3: clears dueDate with null", async () => {
    const task = await create({ title: "clear me", dueDate: "2026-12-01" });
    expect(task.overdue).toBe(true);
    const res = await patch(task.id, { dueDate: null });
    expect(res.statusCode).toBe(200);
    const updated = res.json<DueTask>();
    expect(updated.dueDate).toBeNull();
    expect(updated.overdue).toBe(false);
    expect((await getOne(task.id)).dueDate).toBeNull();
  });

  it("AC3: accepts dueDate alone as a PATCH body", async () => {
    const task = await create({ title: "only date", description: "keep me" });
    clock.set("2026-12-06T13:00:00Z");
    const res = await patch(task.id, { dueDate: "2027-01-15" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({
      ...task,
      dueDate: "2027-01-15",
      overdue: false,
      updatedAt: "2026-12-06T13:00:00.000Z",
    });
  });

  it("AC3: leaves dueDate unchanged when a PATCH omits it", async () => {
    const task = await create({ title: "keep date", dueDate: "2026-12-31" });
    const res = await patch(task.id, { title: "renamed" });
    expect(res.statusCode).toBe(200);
    expect(res.json<DueTask>().dueDate).toBe("2026-12-31");
  });

  it("AC4: is overdue when dueDate is before today UTC and not done", async () => {
    const todo = await create({ title: "late todo", dueDate: "2026-12-05" });
    expect(todo.overdue).toBe(true);
    const inProgress = await create({ title: "late wip", dueDate: "2026-01-01" });
    const res = await patch(inProgress.id, { status: "in_progress" });
    expect(res.json<DueTask>().overdue).toBe(true);
  });

  it("AC4: is not overdue when due today", async () => {
    const task = await create({ title: "due today", dueDate: "2026-12-06" });
    expect(task.overdue).toBe(false);
    expect((await getOne(task.id)).overdue).toBe(false);
  });

  it("AC4: is not overdue when due in the future", async () => {
    const task = await create({ title: "future", dueDate: "2026-12-07" });
    expect(task.overdue).toBe(false);
  });

  it("AC4: is never overdue when done", async () => {
    const task = await create({ title: "late but done", dueDate: "2026-11-01" });
    expect(task.overdue).toBe(true);
    const res = await patch(task.id, { status: "done" });
    expect(res.statusCode).toBe(200);
    expect(res.json<DueTask>().overdue).toBe(false);
    expect((await getOne(task.id)).overdue).toBe(false);
    const reopened = await patch(task.id, { status: "todo" });
    expect(reopened.json<DueTask>().overdue).toBe(true);
  });

  it("AC4: uses the UTC date of the store clock", async () => {
    clock.set("2026-12-31T23:30:00Z");
    const task = await create({ title: "midnight", dueDate: "2026-12-31" });
    expect(task.overdue).toBe(false);
    clock.set("2027-01-01T00:00:00Z");
    expect((await getOne(task.id)).overdue).toBe(true);
  });

  it.each(INVALID_DUE_DATES)("AC5: rejects invalid dueDate %j on POST", async (dueDate) => {
    const res = await post({ title: "bad date", dueDate });
    expect(res.statusCode).toBe(400);
    const body = res.json<Record<string, unknown>>();
    expect(Object.keys(body).sort()).toEqual(["error", "issues"]);
    expect(body.error).toBe("ValidationError");
    expect(Array.isArray(body.issues)).toBe(true);
    expect(await listAll()).toEqual([]);
  });

  it.each(INVALID_DUE_DATES)("AC5: rejects invalid dueDate %j on PATCH", async (dueDate) => {
    const task = await create({ title: "valid", dueDate: "2026-12-31" });
    const res = await patch(task.id, { dueDate });
    expect(res.statusCode).toBe(400);
    const body = res.json<Record<string, unknown>>();
    expect(Object.keys(body).sort()).toEqual(["error", "issues"]);
    expect(body.error).toBe("ValidationError");
    expect(Array.isArray(body.issues)).toBe(true);
    expect(await getOne(task.id)).toEqual(task);
  });

  it("AC5: accepts a real leap day", async () => {
    const task = await create({ title: "leap", dueDate: "2028-02-29" });
    expect(task.dueDate).toBe("2028-02-29");
  });

  it("AC6: ignores overdue in a POST body", async () => {
    const past = await create({ title: "past", dueDate: "2026-12-01", overdue: false });
    expect(past.overdue).toBe(true);
    const future = await create({ title: "future", dueDate: "2027-01-01", overdue: true });
    expect(future.overdue).toBe(false);
    const none = await create({ title: "none", overdue: true });
    expect(none.overdue).toBe(false);
  });

  it("AC6: ignores overdue in a PATCH body", async () => {
    const task = await create({ title: "on time", dueDate: "2027-01-01" });
    const res = await patch(task.id, { title: "still on time", overdue: true });
    expect(res.statusCode).toBe(200);
    expect(res.json<DueTask>().overdue).toBe(false);
    expect((await getOne(task.id)).overdue).toBe(false);

    const late = await create({ title: "late", dueDate: "2026-12-01" });
    const lateRes = await patch(late.id, { title: "still late", overdue: false });
    expect(lateRes.json<DueTask>().overdue).toBe(true);
  });

  it("AC7: GET /tasks/:id and GET /tasks include dueDate and overdue", async () => {
    const late = await create({ title: "late", dueDate: "2026-12-01" });
    clock.set("2026-12-06T12:00:01Z");
    const none = await create({ title: "none" });

    const one = await getOne(late.id);
    expect(Object.keys(one).sort()).toEqual(TASK_KEYS);
    expect(one).toEqual(late);
    expect(one.overdue).toBe(true);

    const list = await listAll();
    expect(list).toHaveLength(2);
    for (const t of list) expect(Object.keys(t).sort()).toEqual(TASK_KEYS);
    expect(list.map((t) => [t.id, t.dueDate, t.overdue])).toEqual([
      [late.id, "2026-12-01", true],
      [none.id, null, false],
    ]);
  });

  it("AC7: becomes overdue when the clock passes the due date without a write", async () => {
    clock.set("2026-12-10T09:00:00Z");
    const task = await create({ title: "soon late", dueDate: "2026-12-10" });
    expect(task.overdue).toBe(false);
    expect((await getOne(task.id)).overdue).toBe(false);

    clock.set("2026-12-11T00:00:00Z");
    const one = await getOne(task.id);
    expect(one.overdue).toBe(true);
    expect(one.updatedAt).toBe(task.updatedAt);

    const [listed] = await listAll();
    expect(listed?.overdue).toBe(true);
    expect(listed?.updatedAt).toBe(task.updatedAt);
  });
});
