import { describe, expect, it } from "vitest";
import { asUser, setupTestApp } from "../helpers/app.js";

const monstera = {
  name: "Монстера",
  species: "Monstera deliciosa",
  location: "вітальня",
  wateringIntervalDays: 7,
  fertilizingIntervalDays: 30,
};

describe("plants", () => {
  const { app } = setupTestApp();
  const nika = asUser(app, 1);
  const test = asUser(app, 2);

  async function createPlant(user, body = monstera) {
    const response = await user.post("/plants", body);
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  describe("POST /plants", () => {
    it("creates a plant owned by the current user", async () => {
      const response = await nika.post("/plants", monstera);

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        id: 1,
        userId: 1,
        ...monstera,
        createdAt: expect.any(String),
      });
    });

    it("fills optional fields with null", async () => {
      const plant = await createPlant(nika, {
        name: "Фікус",
        wateringIntervalDays: 3,
      });

      expect(plant).toMatchObject({
        species: null,
        location: null,
        fertilizingIntervalDays: null,
      });
    });

    it("stores blank species and location as null (rule 22)", async () => {
      const plant = await createPlant(nika, {
        ...monstera,
        species: "",
        location: "   ",
      });

      expect(plant).toMatchObject({ species: null, location: null });
    });

    it("ignores unknown fields such as userId", async () => {
      const plant = await createPlant(nika, { ...monstera, userId: 2 });

      expect(plant.userId).toBe(1);
    });

    it.each([
      { name: "without name", body: { wateringIntervalDays: 7 } },
      { name: "with empty name", body: { ...monstera, name: "" } },
      {
        name: "with name over 100 chars",
        body: { ...monstera, name: "a".repeat(101) },
      },
      { name: "without watering interval", body: { name: "Фікус" } },
      {
        name: "with watering interval 0",
        body: { ...monstera, wateringIntervalDays: 0 },
      },
      {
        name: "with watering interval 366",
        body: { ...monstera, wateringIntervalDays: 366 },
      },
      {
        name: "with fractional interval",
        body: { ...monstera, wateringIntervalDays: 1.5 },
      },
    ])("rejects a plant $name with 400", async ({ body }) => {
      const response = await nika.post("/plants", body);

      expect(response.statusCode).toBe(400);
      expect((await nika.get("/plants")).json()).toEqual([]);
    });
  });

  describe("GET /plants", () => {
    it("lists only own plants sorted by id", async () => {
      await createPlant(nika, { ...monstera, name: "Перша" });
      await createPlant(test, { ...monstera, name: "Чужа" });
      await createPlant(nika, { ...monstera, name: "Друга" });

      const response = await nika.get("/plants");

      expect(response.statusCode).toBe(200);
      expect(response.json().map(({ id, name }) => [id, name])).toEqual([
        [1, "Перша"],
        [3, "Друга"],
      ]);
    });
  });

  describe("GET /plants/:plantId", () => {
    it("returns own plant", async () => {
      const plant = await createPlant(nika);

      const response = await nika.get(`/plants/${plant.id}`);

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(plant);
    });

    it.each([
      { name: "another user's plant", path: "/plants/1" },
      { name: "missing plant", path: "/plants/999" },
    ])("returns 404 for $name", async ({ path }) => {
      await createPlant(nika);

      const response = await test.get(path);

      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({
        statusCode: 404,
        error: "Not Found",
        message: "Plant not found",
      });
    });

    it("returns 400 for a non-numeric id", async () => {
      expect((await nika.get("/plants/abc")).statusCode).toBe(400);
    });
  });

  describe("PATCH /plants/:plantId", () => {
    it("changes only the given fields", async () => {
      const plant = await createPlant(nika);

      const response = await nika.patch(`/plants/${plant.id}`, {
        location: "спальня",
        fertilizingIntervalDays: null,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({
        ...plant,
        location: "спальня",
        fertilizingIntervalDays: null,
      });
    });

    it("stores blank location as null and keeps species (rule 22)", async () => {
      const plant = await createPlant(nika);

      const response = await nika.patch(`/plants/${plant.id}`, {
        location: " ",
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ ...plant, location: null });
    });

    it("rejects an empty body with 400", async () => {
      const plant = await createPlant(nika);

      expect((await nika.patch(`/plants/${plant.id}`, {})).statusCode).toBe(
        400,
      );
    });

    it("returns 404 for another user's plant and keeps it unchanged", async () => {
      const plant = await createPlant(nika);

      const response = await test.patch(`/plants/${plant.id}`, {
        name: "Вкрадена",
      });

      expect(response.statusCode).toBe(404);
      expect((await nika.get(`/plants/${plant.id}`)).json()).toEqual(plant);
    });
  });

  describe("DELETE /plants/:plantId", () => {
    it("deletes own plant", async () => {
      const plant = await createPlant(nika);

      const response = await nika.delete(`/plants/${plant.id}`);

      expect(response.statusCode).toBe(204);
      expect(response.body).toBe("");
      expect((await nika.get(`/plants/${plant.id}`)).statusCode).toBe(404);
    });

    it("returns 404 for another user's plant and keeps it", async () => {
      const plant = await createPlant(nika);

      expect((await test.delete(`/plants/${plant.id}`)).statusCode).toBe(404);
      expect((await nika.get(`/plants/${plant.id}`)).statusCode).toBe(200);
    });
  });
});
