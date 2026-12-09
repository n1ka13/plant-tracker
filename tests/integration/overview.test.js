import { describe, expect, it } from "vitest";
import { addDays, todayInKyiv } from "../../src/shared/dates.js";
import { asUser, setupTestApp } from "../helpers/app.js";

describe("overview", () => {
  const { app } = setupTestApp();
  const nika = asUser(app, 1);
  const test = asUser(app, 2);
  const today = todayInKyiv();
  const daysAgo = (days) => addDays(today, -days);

  async function createPlant(user, body) {
    const response = await user.post("/plants", {
      name: "Монстера",
      wateringIntervalDays: 7,
      ...body,
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  async function addCare(user, plantId, type, date) {
    const response = await user.post(`/plants/${plantId}/care`, {
      type,
      date,
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  async function getToday(user = nika) {
    const response = await user.get("/overview/today");
    expect(response.statusCode).toBe(200);
    return response.json();
  }

  async function getStats(user = nika) {
    const response = await user.get("/overview/stats");
    expect(response.statusCode).toBe(200);
    return response.json();
  }

  describe("GET /overview/today", () => {
    it("returns empty lists without plants", async () => {
      expect(await getToday()).toEqual({ date: today, today: [], overdue: [] });
    });

    it("lists a new plant for today for every care type it has", async () => {
      const monstera = await createPlant(nika, { fertilizingIntervalDays: 30 });
      const ficus = await createPlant(nika, { name: "Фікус" });

      expect(await getToday()).toEqual({
        date: today,
        today: [
          {
            plantId: monstera.id,
            plantName: "Монстера",
            type: "water",
            dueDate: today,
          },
          {
            plantId: monstera.id,
            plantName: "Монстера",
            type: "fertilize",
            dueDate: today,
          },
          {
            plantId: ficus.id,
            plantName: "Фікус",
            type: "water",
            dueDate: today,
          },
        ],
        overdue: [],
      });
    });

    it("puts care into today, overdue or nowhere by the next date", async () => {
      const dueToday = await createPlant(nika, { name: "Сьогодні" });
      const overdue = await createPlant(nika, { name: "Прострочена" });
      const later = await createPlant(nika, { name: "Пізніше" });
      await addCare(nika, dueToday.id, "water", daysAgo(7));
      await addCare(nika, overdue.id, "water", daysAgo(10));
      await addCare(nika, later.id, "water", daysAgo(6));

      expect(await getToday()).toEqual({
        date: today,
        today: [
          {
            plantId: dueToday.id,
            plantName: "Сьогодні",
            type: "water",
            dueDate: today,
          },
        ],
        overdue: [
          {
            plantId: overdue.id,
            plantName: "Прострочена",
            type: "water",
            dueDate: daysAgo(3),
            daysOverdue: 3,
          },
        ],
      });
    });

    it("counts from the latest care event", async () => {
      const plant = await createPlant(nika);
      await addCare(nika, plant.id, "water", daysAgo(10));
      await addCare(nika, plant.id, "water", daysAgo(2));
      await addCare(nika, plant.id, "water", daysAgo(20));

      expect(await getToday()).toMatchObject({ today: [], overdue: [] });
    });

    it("recounts the next date after the latest event is deleted", async () => {
      const plant = await createPlant(nika);
      await addCare(nika, plant.id, "water", daysAgo(10));
      const latest = await addCare(nika, plant.id, "water", daysAgo(1));

      await nika.delete(`/plants/${plant.id}/care/${latest.id}`);

      expect((await getToday()).overdue).toEqual([
        expect.objectContaining({ plantId: plant.id, daysOverdue: 3 }),
      ]);
    });

    it("recounts the next date from the latest event when the interval changes", async () => {
      const plant = await createPlant(nika);
      const event = await addCare(nika, plant.id, "water", daysAgo(3));
      expect(await getToday()).toMatchObject({ today: [], overdue: [] });

      const response = await nika.patch(`/plants/${plant.id}`, {
        wateringIntervalDays: 2,
      });

      expect(response.statusCode).toBe(200);
      expect((await getToday()).overdue).toEqual([
        {
          plantId: plant.id,
          plantName: "Монстера",
          type: "water",
          dueDate: daysAgo(1),
          daysOverdue: 1,
        },
      ]);
      expect((await nika.get(`/plants/${plant.id}/care`)).json()).toEqual([
        event,
      ]);
    });

    it("sorts overdue care by due date, then by plant id", async () => {
      const first = await createPlant(nika, { name: "Перша" });
      const second = await createPlant(nika, { name: "Друга" });
      const third = await createPlant(nika, { name: "Третя" });
      await addCare(nika, first.id, "water", daysAgo(8));
      await addCare(nika, second.id, "water", daysAgo(9));
      await addCare(nika, third.id, "water", daysAgo(8));

      expect(
        (await getToday()).overdue.map(({ plantId, daysOverdue }) => [
          plantId,
          daysOverdue,
        ]),
      ).toEqual([
        [second.id, 2],
        [first.id, 1],
        [third.id, 1],
      ]);
    });

    it("shows only the current user's plants", async () => {
      await createPlant(test, { name: "Чужа" });

      expect(await getToday()).toEqual({ date: today, today: [], overdue: [] });
      expect((await getToday(test)).today).toHaveLength(1);
    });
  });

  describe("GET /overview/stats", () => {
    it("returns a 30-day period ending today", async () => {
      expect(await getStats()).toEqual({
        from: daysAgo(29),
        to: today,
        totals: { water: 0, fertilize: 0 },
        plants: [],
        overdueCount: 0,
      });
    });

    it("counts care events inside the period, including both ends", async () => {
      const plant = await createPlant(nika, { fertilizingIntervalDays: 30 });
      await addCare(nika, plant.id, "water", today);
      await addCare(nika, plant.id, "water", daysAgo(29));
      await addCare(nika, plant.id, "water", daysAgo(30));
      await addCare(nika, plant.id, "fertilize", daysAgo(15));

      expect((await getStats()).plants).toEqual([
        { plantId: plant.id, plantName: "Монстера", water: 2, fertilize: 1 },
      ]);
    });

    it("sums totals over plants and lists plants without care as zero", async () => {
      const first = await createPlant(nika, { name: "Перша" });
      const second = await createPlant(nika, { name: "Друга" });
      const third = await createPlant(nika, { name: "Третя" });
      await addCare(nika, first.id, "water", daysAgo(1));
      await addCare(nika, first.id, "water", daysAgo(2));
      await addCare(nika, second.id, "water", daysAgo(1));
      await addCare(nika, second.id, "fertilize", daysAgo(1));

      expect(await getStats()).toMatchObject({
        totals: { water: 3, fertilize: 1 },
        plants: [
          { plantId: first.id, water: 2, fertilize: 0 },
          { plantId: second.id, water: 1, fertilize: 1 },
          { plantId: third.id, water: 0, fertilize: 0 },
        ],
      });
    });

    it("counts overdue plants, not overdue care items", async () => {
      const both = await createPlant(nika, {
        name: "Обидва",
        fertilizingIntervalDays: 30,
      });
      const fresh = await createPlant(nika, { name: "Свіжа" });
      await createPlant(nika, { name: "Нова" });
      await addCare(nika, both.id, "water", daysAgo(10));
      await addCare(nika, both.id, "fertilize", daysAgo(40));
      await addCare(nika, fresh.id, "water", today);

      expect((await getStats()).overdueCount).toBe(1);
    });

    it("counts only the current user's plants", async () => {
      const plant = await createPlant(test, { name: "Чужа" });
      await addCare(test, plant.id, "water", daysAgo(10));

      expect(await getStats()).toMatchObject({
        totals: { water: 0, fertilize: 0 },
        plants: [],
        overdueCount: 0,
      });
    });
  });
});
