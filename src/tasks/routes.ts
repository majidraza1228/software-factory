import type { FastifyInstance, FastifyReply } from "fastify";
import type { ZodError } from "zod";
import { createTaskInput, listTasksQuery, updateTaskInput } from "./schema.js";
import type { TaskStore } from "./store.js";

interface IdParams {
  id: string;
}

function validationError(reply: FastifyReply, error: ZodError): FastifyReply {
  return reply.code(400).send({ error: "ValidationError", issues: error.issues });
}

function notFound(reply: FastifyReply): FastifyReply {
  return reply.code(404).send({ error: "NotFound" });
}

export function registerTaskRoutes(app: FastifyInstance, store: TaskStore): void {
  app.get("/tasks", (request, reply) => {
    const parsed = listTasksQuery.safeParse(request.query);
    if (!parsed.success) return validationError(reply, parsed.error);
    const { limit, offset } = parsed.data;
    const { data, total } = store.query(parsed.data);
    return { data, meta: { total, limit, offset } };
  });

  app.post("/tasks", (request, reply) => {
    const parsed = createTaskInput.safeParse(request.body);
    if (!parsed.success) return validationError(reply, parsed.error);
    return reply.code(201).send(store.create(parsed.data));
  });

  app.get<{ Params: IdParams }>("/tasks/:id", (request, reply) => {
    const task = store.get(request.params.id);
    return task ?? notFound(reply);
  });

  app.patch<{ Params: IdParams }>("/tasks/:id", (request, reply) => {
    const parsed = updateTaskInput.safeParse(request.body);
    if (!parsed.success) return validationError(reply, parsed.error);
    const task = store.update(request.params.id, parsed.data);
    return task ?? notFound(reply);
  });

  app.delete<{ Params: IdParams }>("/tasks/:id", (request, reply) => {
    return store.delete(request.params.id) ? reply.code(204).send() : notFound(reply);
  });
}
