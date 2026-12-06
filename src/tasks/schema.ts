import { z } from "zod";

export const taskStatus = z.enum(["todo", "in_progress", "done"]);
export type TaskStatus = z.infer<typeof taskStatus>;

export const taskPriority = z.enum(["low", "medium", "high"]);
export type TaskPriority = z.infer<typeof taskPriority>;

export const createTaskInput = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().max(2000).optional(),
  priority: taskPriority.optional(),
});
export type CreateTaskInput = z.infer<typeof createTaskInput>;

export const updateTaskInput = z
  .object({
    title: z.string().trim().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    status: taskStatus.optional(),
    priority: taskPriority.optional(),
  })
  .refine((v) => Object.keys(v).length > 0, { message: "At least one field is required" });
export type UpdateTaskInput = z.infer<typeof updateTaskInput>;

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  priority: TaskPriority;
  createdAt: string;
  updatedAt: string;
}
