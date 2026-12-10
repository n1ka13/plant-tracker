import { describe, expect, it } from "vitest";
import { startServer, waitUntilReady } from "../helpers/server.js";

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
});
