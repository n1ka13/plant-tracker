import pino from "pino";
import { afterAll, beforeEach } from "vitest";
import { buildApp } from "../../src/app.js";
import { createLoggers } from "../../src/shared/logger.js";
import { createTestDatabase, resetDatabase } from "./database.js";

export function buildTestApp(db, loggers = createLoggers("silent")) {
  return buildApp({ version: "test", loggers, db });
}

export function createCapturingLoggers() {
  const lines = [];
  const root = pino(
    { level: "info" },
    { write: (line) => lines.push(JSON.parse(line)) },
  );
  const bpId = "startup-test";

  return {
    lines,
    loggers: { root, startup: { bpId, logger: root.child({ bpId }) } },
  };
}

export function setupTestApp() {
  const db = createTestDatabase();
  const app = buildTestApp(db);

  beforeEach(() => resetDatabase(db));

  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  return { db, app };
}

export function asUser(app, userId) {
  const headers = { "x-user-id": String(userId) };

  return {
    get: (url) => app.inject({ method: "GET", url, headers }),
    post: (url, payload) =>
      app.inject({ method: "POST", url, headers, payload }),
    patch: (url, payload) =>
      app.inject({ method: "PATCH", url, headers, payload }),
    delete: (url) => app.inject({ method: "DELETE", url, headers }),
  };
}
