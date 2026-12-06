import Fastify, { type FastifyInstance } from "fastify";
import { registerTaskRoutes } from "./tasks/routes.js";
import { TaskStore } from "./tasks/store.js";

export interface AppOptions {
  store?: TaskStore;
  logger?: boolean;
}

export function buildApp(options: AppOptions = {}): FastifyInstance {
  const app = Fastify({ logger: options.logger ?? false });
  const store = options.store ?? new TaskStore();

  app.get("/health", () => ({ status: "ok" }));
  registerTaskRoutes(app, store);

  return app;
}
