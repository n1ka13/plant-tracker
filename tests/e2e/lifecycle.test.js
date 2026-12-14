import { describe, expect, it } from "vitest";
import { startServer, waitForLog, waitUntilReady } from "../helpers/server.js";

describe("server lifecycle", () => {
  it("shuts down with code 0 on SIGTERM under the startup id", async () => {
    const server = startServer({
      port: 3101,
      databaseUrl: process.env.DATABASE_URL,
    });
    await waitUntilReady(server);

    expect(await server.stop()).toBe(0);

    const logs = server.logs();
    const connected = logs.find((line) => line.msg === "database connected");
    const shutdown = logs.filter((line) =>
      ["shutting down", "shutdown complete"].includes(line.msg),
    );
    expect(connected.bpId).toMatch(/^startup-/);
    expect(shutdown.map((line) => [line.msg, line.bpId])).toEqual([
      ["shutting down", connected.bpId],
      ["shutdown complete", connected.bpId],
    ]);
  });

  it("exits with code 1 when the database is unreachable on start", async () => {
    const server = startServer({
      port: 3102,
      databaseUrl: "postgresql://plant:plant@127.0.0.1:1/plant_tracker_test",
    });

    expect(await server.exited).toBe(1);

    const attempts = server
      .logs()
      .filter((line) => line.msg === "database connection failed");
    expect(attempts.map((line) => line.attempt)).toEqual([1, 2, 3, 4, 5]);
  }, 20000);

  it("prepares the database before it accepts traffic", async () => {
    const server = startServer({
      port: 3103,
      databaseUrl: process.env.DATABASE_URL,
      env: { MIGRATE_ON_START: "true", SEED_ON_START: "true" },
    });
    await waitUntilReady(server);
    await waitForLog(server, "index ready");

    expect(await server.stop()).toBe(0);

    const messages = server.logs().map((line) => line.msg);
    const position = (text) =>
      messages.findIndex((message) => message.startsWith(text));

    expect(position("applying schema migrations")).toBeGreaterThan(-1);
    expect(position("applying schema migrations")).toBeLessThan(
      position("applying data migrations"),
    );
    expect(position("applying data migrations")).toBeLessThan(
      position("seeding"),
    );
    expect(position("seeding")).toBeLessThan(position("Server listening"));
    expect(position("Server listening")).toBeLessThan(position("index ready"));
  }, 30000);
});
