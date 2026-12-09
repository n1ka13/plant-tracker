import { buildApp } from "../../src/app.js";
import { createLoggers } from "../../src/shared/logger.js";

export function buildTestApp(db) {
  return buildApp({ version: "test", loggers: createLoggers("silent"), db });
}
