import { z } from "zod";

export const taskStatus = z.enum(["todo", "in_progress", "done"]);
export type TaskStatus = z.infer<typeof taskStatus>;

/** Calendar date `YYYY-MM-DD` (strict, real date), or `null` for "no due date". */
export const dueDate = z.string().date().nullable();

export const createTaskInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional(),
  dueDate: dueDate.optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskInput>;

export const updateTaskInput = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    status: taskStatus.optional(),
    dueDate: dueDate.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });
export type UpdateTaskInput = z.infer<typeof updateTaskInput>;

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  dueDate: string | null;
  overdue: boolean;
  createdAt: string;
  updatedAt: string;
}
