import { beforeAll, describe, expect, inject, it } from "vitest";
import { addDays, todayInKyiv } from "../../src/shared/dates.js";
import { createTestDatabase, resetDatabase } from "../helpers/database.js";

const baseUrl = inject("baseUrl");
const today = todayInKyiv();

function request(method, path, { userId = 1, body, headers = {} } = {}) {
  return fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      "x-user-id": String(userId),
      ...(body ? { "content-type": "application/json" } : {}),
      ...headers,
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("plant care scenario over HTTP", () => {
  beforeAll(async () => {
    const db = createTestDatabase();
    await resetDatabase(db);
    await db.$disconnect();
  });

  it("serves /health and /version without a user", async () => {
    const health = await fetch(`${baseUrl}/health`);
    const version = await fetch(`${baseUrl}/version`);

    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });
    expect(await version.json()).toEqual({ version: "e2e" });
  });

  it("goes from a new plant to overview and deletion", async () => {
    const created = await request("POST", "/plants", {
      body: {
        name: "Монстера",
        wateringIntervalDays: 7,
        fertilizingIntervalDays: 30,
      },
      headers: { "x-request-id": "e2e-scenario-1" },
    });
    expect(created.status).toBe(201);
    expect(created.headers.get("x-request-id")).toBe("e2e-scenario-1");
    const plant = await created.json();

    const fresh = await (await request("GET", "/overview/today")).json();
    expect(fresh.today.map(({ type }) => type)).toEqual(["water", "fertilize"]);
    expect(fresh.overdue).toEqual([]);

    const watered = await request("POST", `/plants/${plant.id}/care`, {
      body: { type: "water" },
    });
    expect(watered.status).toBe(201);
    const event = await watered.json();

    const again = await request("POST", `/plants/${plant.id}/care`, {
      body: { type: "water" },
    });
    expect(again.status).toBe(200);
    expect(await again.json()).toEqual(event);

    const fertilized = await request("POST", `/plants/${plant.id}/care`, {
      body: { type: "fertilize", date: addDays(today, -40) },
    });
    expect(fertilized.status).toBe(201);

    const overview = await (await request("GET", "/overview/today")).json();
    expect(overview).toEqual({
      date: today,
      today: [],
      overdue: [
        {
          plantId: plant.id,
          plantName: "Монстера",
          type: "fertilize",
          dueDate: addDays(today, -10),
          daysOverdue: 10,
        },
      ],
    });

    const stats = await (await request("GET", "/overview/stats")).json();
    expect(stats).toMatchObject({
      totals: { water: 1, fertilize: 0 },
      overdueCount: 1,
    });

    const foreign = await request("GET", `/plants/${plant.id}`, { userId: 2 });
    expect(foreign.status).toBe(404);

    const deleted = await request("DELETE", `/plants/${plant.id}`);
    expect(deleted.status).toBe(204);

    const empty = await (await request("GET", "/overview/today")).json();
    expect(empty).toEqual({ date: today, today: [], overdue: [] });
  });

  it("generates a new request id when the header is invalid", async () => {
    const response = await request("GET", "/plants", {
      headers: { "x-request-id": "bad id with spaces" },
    });

    expect(response.status).toBe(200);
    expect(response.headers.get("x-request-id")).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });
});
