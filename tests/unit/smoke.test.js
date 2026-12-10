import { execSync } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../../src/app.js";
import { config } from "../../src/config.js";
import { createLoggers } from "../../src/shared/logger.js";

describe("smoke", () => {
  const app = buildApp({
    version: config.version,
    loggers: createLoggers("silent"),
  });
  let baseUrl;

  beforeAll(async () => {
    baseUrl = await app.listen({ port: 0, host: "127.0.0.1" });
  });

  afterAll(async () => {
    await app.close();
  });

  it("GET /health returns ok", async () => {
    const response = await fetch(`${baseUrl}/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
  });

  it("GET /version returns APP_VERSION or current commit sha", async () => {
    const expected =
      process.env.APP_VERSION ??
      execSync("git rev-parse --short HEAD").toString().trim();
    const response = await fetch(`${baseUrl}/version`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ version: expected });
  });
});
