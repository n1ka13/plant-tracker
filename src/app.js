import Fastify from "fastify";
import { systemRoutes } from "./modules/system/system.routes.js";

export function buildApp({ version, logger = false }) {
  const app = Fastify({ logger });
  systemRoutes(app, { version });
  return app;
}
