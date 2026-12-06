/**
 * The exact public key set of a Task, sorted. Shared by every test that asserts the response
 * shape, so a ticket that adds a field updates it in one place instead of several.
 */
export const TASK_KEYS = [
  "createdAt",
  "description",
  "dueDate",
  "id",
  "overdue",
  "priority",
  "status",
  "title",
  "updatedAt",
];
