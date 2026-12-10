import { describe, expect, it } from "vitest";
import { addDays, todayInKyiv } from "../../src/shared/dates.js";
import { asUser, setupTestApp } from "../helpers/app.js";

describe("care", () => {
  const { db, app } = setupTestApp();
  const nika = asUser(app, 1);
  const test = asUser(app, 2);
  const today = todayInKyiv();

  async function createPlant(user) {
    const response = await user.post("/plants", {
      name: "Монстера",
      wateringIntervalDays: 7,
      fertilizingIntervalDays: 30,
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  async function addCare(user, plantId, body) {
    const response = await user.post(`/plants/${plantId}/care`, body);
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  async function listCare(plantId) {
    return (await nika.get(`/plants/${plantId}/care`)).json();
  }

  describe("POST /plants/:plantId/care", () => {
    it("adds a care event for today when date is omitted", async () => {
      const plant = await createPlant(nika);

      const response = await nika.post(`/plants/${plant.id}/care`, {
        type: "water",
      });

      expect(response.statusCode).toBe(201);
      expect(response.json()).toEqual({
        id: 1,
        plantId: plant.id,
        type: "water",
        date: today,
        createdAt: expect.any(String),
      });
    });

    it("adds a care event in the past", async () => {
      const plant = await createPlant(nika);
      const date = addDays(today, -3);

      const event = await addCare(nika, plant.id, { type: "fertilize", date });

      expect(event).toMatchObject({ type: "fertilize", date });
    });

    it("returns the existing event with 200 for the same plant, type and date", async () => {
      const plant = await createPlant(nika);
      const first = await addCare(nika, plant.id, { type: "water" });

      const response = await nika.post(`/plants/${plant.id}/care`, {
        type: "water",
        date: today,
      });

      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual(first);
      expect(await listCare(plant.id)).toEqual([first]);
    });

    it("creates a separate event for another type on the same date", async () => {
      const plant = await createPlant(nika);
      const water = await addCare(nika, plant.id, { type: "water" });

      const fertilize = await addCare(nika, plant.id, { type: "fertilize" });

      expect(fertilize.id).not.toBe(water.id);
      expect(await listCare(plant.id)).toHaveLength(2);
    });

    it("keeps one event when the same care is sent twice at once", async () => {
      const plant = await createPlant(nika);
      const body = { type: "water", date: today };

      const responses = await Promise.all([
        nika.post(`/plants/${plant.id}/care`, body),
        nika.post(`/plants/${plant.id}/care`, body),
      ]);

      expect(responses.map((response) => response.statusCode).sort()).toEqual([
        200, 201,
      ]);
      const [first, second] = responses.map((response) => response.json());
      expect(second).toEqual(first);
      expect(await listCare(plant.id)).toEqual([first]);
    });

    it("rejects a date in the future with 400", async () => {
      const plant = await createPlant(nika);

      const response = await nika.post(`/plants/${plant.id}/care`, {
        type: "water",
        date: addDays(today, 1),
      });

      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        statusCode: 400,
        error: "Bad Request",
        message: "Date cannot be in the future",
      });
      expect(await listCare(plant.id)).toEqual([]);
    });

    it.each([
      { name: "unknown type", body: { type: "prune" } },
      { name: "missing type", body: { date: "2026-12-01" } },
      {
        name: "date in another format",
        body: { type: "water", date: "01.12.2026" },
      },
      { name: "impossible date", body: { type: "water", date: "2026-02-30" } },
    ])("rejects $name with 400", async ({ body }) => {
      const plant = await createPlant(nika);

      const response = await nika.post(`/plants/${plant.id}/care`, body);

      expect(response.statusCode).toBe(400);
      expect(await listCare(plant.id)).toEqual([]);
    });

    it("returns 404 for another user's plant and adds nothing", async () => {
      const plant = await createPlant(nika);

      const response = await test.post(`/plants/${plant.id}/care`, {
        type: "water",
      });

      expect(response.statusCode).toBe(404);
      expect(response.json().message).toBe("Plant not found");
      expect(await listCare(plant.id)).toEqual([]);
    });
  });

  describe("GET /plants/:plantId/care", () => {
    it("lists events from newest date, then from larger id", async () => {
      const plant = await createPlant(nika);
      const old = await addCare(nika, plant.id, {
        type: "water",
        date: addDays(today, -5),
      });
      const water = await addCare(nika, plant.id, { type: "water" });
      const fertilize = await addCare(nika, plant.id, { type: "fertilize" });
      const middle = await addCare(nika, plant.id, {
        type: "fertilize",
        date: addDays(today, -2),
      });

      expect(await listCare(plant.id)).toEqual([fertilize, water, middle, old]);
    });

    it("returns 404 for another user's plant", async () => {
      const plant = await createPlant(nika);

      expect((await test.get(`/plants/${plant.id}/care`)).statusCode).toBe(404);
    });
  });

  describe("DELETE /plants/:plantId/care/:eventId", () => {
    it("deletes an event of own plant", async () => {
      const plant = await createPlant(nika);
      const water = await addCare(nika, plant.id, { type: "water" });
      const fertilize = await addCare(nika, plant.id, { type: "fertilize" });

      const response = await nika.delete(
        `/plants/${plant.id}/care/${water.id}`,
      );

      expect(response.statusCode).toBe(204);
      expect(await listCare(plant.id)).toEqual([fertilize]);
    });

    it("returns 404 for an event of another plant and keeps it", async () => {
      const first = await createPlant(nika);
      const second = await createPlant(nika);
      const event = await addCare(nika, first.id, { type: "water" });

      const response = await nika.delete(
        `/plants/${second.id}/care/${event.id}`,
      );

      expect(response.statusCode).toBe(404);
      expect(response.json().message).toBe("Care event not found");
      expect(await listCare(first.id)).toEqual([event]);
    });

    it("returns 404 for a missing event", async () => {
      const plant = await createPlant(nika);

      const response = await nika.delete(`/plants/${plant.id}/care/999`);

      expect(response.statusCode).toBe(404);
      expect(response.json().message).toBe("Care event not found");
    });

    it("returns 404 for an event of another user's plant and keeps it", async () => {
      const plant = await createPlant(nika);
      const event = await addCare(nika, plant.id, { type: "water" });

      const response = await test.delete(
        `/plants/${plant.id}/care/${event.id}`,
      );

      expect(response.statusCode).toBe(404);
      expect(response.json().message).toBe("Plant not found");
      expect(await listCare(plant.id)).toEqual([event]);
    });
  });

  it("deletes care events together with the plant", async () => {
    const plant = await createPlant(nika);
    await addCare(nika, plant.id, { type: "water" });
    await addCare(nika, plant.id, { type: "fertilize" });

    expect((await nika.delete(`/plants/${plant.id}`)).statusCode).toBe(204);
    expect(
      await db.careEvent.findMany({ where: { plantId: plant.id } }),
    ).toEqual([]);
  });
});
