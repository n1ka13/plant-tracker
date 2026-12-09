import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../helpers/app.js";
import { createTestDatabase, resetDatabase } from "../helpers/database.js";

const invalidHeader = "Missing or invalid X-User-Id header";

describe("X-User-Id", () => {
  const db = createTestDatabase();
  const app = buildTestApp(db);

  beforeEach(() => resetDatabase(db));

  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it.each([
    { name: "missing header", headers: {}, message: invalidHeader },
    {
      name: "not a number",
      headers: { "x-user-id": "abc" },
      message: invalidHeader,
    },
    {
      name: "leading zero",
      headers: { "x-user-id": "01" },
      message: invalidHeader,
    },
    {
      name: "unknown user",
      headers: { "x-user-id": "999" },
      message: "Unknown user",
    },
  ])("$name → 401", async ({ headers, message }) => {
    const response = await app.inject({
      method: "GET",
      url: "/plants",
      headers,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json()).toEqual({
      statusCode: 401,
      error: "Unauthorized",
      message,
    });
  });

  it("known user → 200 with own plants", async () => {
    const response = await app.inject({
      method: "GET",
      url: "/plants",
      headers: { "x-user-id": "1" },
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual([]);
  });
});
