import { z } from "zod";

export const taskStatus = z.enum(["todo", "in_progress", "done"]);
export type TaskStatus = z.infer<typeof taskStatus>;

export const taskPriority = z.enum(["low", "medium", "high"]);
export type TaskPriority = z.infer<typeof taskPriority>;

/** Calendar date `YYYY-MM-DD` (strict, real date), or `null` for "no due date". */
export const dueDate = z.string().date().nullable();

export const createTaskInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional(),
  priority: taskPriority.optional(),
  dueDate: dueDate.optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskInput>;

export const updateTaskInput = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    status: taskStatus.optional(),
    priority: taskPriority.optional(),
    dueDate: dueDate.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });
export type UpdateTaskInput = z.infer<typeof updateTaskInput>;

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  dueDate: string | null;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}

export const taskSort = z.enum(["createdAt", "-createdAt", "title", "-title"]);
export type TaskSort = z.infer<typeof taskSort>;

/** Query for `GET /tasks`. Non-strict: unknown query keys are ignored so existing clients keep working. */
export const listTasksQuery = z.object({
  status: z
    .string()
    .transform((s) =>
      s
        .split(",")
        .map((part) => part.trim())
        .filter((part) => part.length > 0),
    )
    .pipe(z.array(taskStatus).min(1))
    .optional(),
  q: z.string().optional(),
  sort: taskSort.default("createdAt"),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
export type ListTasksQuery = z.infer<typeof listTasksQuery>;
