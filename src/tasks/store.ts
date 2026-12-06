import { randomUUID } from "node:crypto";
import type { CreateTaskInput, Task, UpdateTaskInput } from "./schema.js";

/** What the store persists: `overdue` is derived on every read, never stored. */
type StoredTask = Omit<Task, "overdue">;

/** In-memory task store. Swap for a database-backed implementation behind the same interface. */
export class TaskStore {
  private readonly tasks = new Map<string, StoredTask>();

  constructor(private readonly now: () => Date = () => new Date()) {}

  create(input: CreateTaskInput): Task {
    const timestamp = this.now().toISOString();
    const task: StoredTask = {
      id: randomUUID(),
      title: input.title,
      description: input.description ?? "",
      status: "todo",
      dueDate: input.dueDate ?? null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.tasks.set(task.id, task);
    return this.present(task);
  }

  list(): Task[] {
    return [...this.tasks.values()]
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map((t) => this.present(t));
  }

  get(id: string): Task | undefined {
    const task = this.tasks.get(id);
    return task && this.present(task);
  }

  update(id: string, input: UpdateTaskInput): Task | undefined {
    const existing = this.tasks.get(id);
    if (!existing) return undefined;
    const updated: StoredTask = {
      ...existing,
      ...(input.title !== undefined && { title: input.title }),
      ...(input.description !== undefined && { description: input.description }),
      ...(input.status !== undefined && { status: input.status }),
      ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
      updatedAt: this.now().toISOString(),
    };
    this.tasks.set(id, updated);
    return this.present(updated);
  }

  delete(id: string): boolean {
    return this.tasks.delete(id);
  }

  /** Today's calendar date in UTC (`YYYY-MM-DD`) from the injected clock. */
  private today(): string {
    return this.now().toISOString().slice(0, 10);
  }

  /** Adds the derived `overdue` flag: due before today (UTC) and not done. */
  private present(task: StoredTask): Task {
    const overdue = task.dueDate !== null && task.dueDate < this.today() && task.status !== "done";
    return { ...task, overdue };
  }
}
