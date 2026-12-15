import { afterAll, describe, expect, it } from "vitest";
import { createDatabase } from "../../src/db/database.js";
import { createCareRepository } from "../../src/modules/care/care.repository.js";
import { createCareService } from "../../src/modules/care/care.service.js";
import { createPlantsRepository } from "../../src/modules/plants/plants.repository.js";
import { createPlantsService } from "../../src/modules/plants/plants.service.js";
import { NotFoundError } from "../../src/shared/errors.js";
import {
  asUser,
  buildTestApp,
  createCapturingLoggers,
  setupTestApp,
} from "../helpers/app.js";
import { inContext } from "../helpers/context.js";
import { todayInKyiv } from "../../src/shared/dates.js";

const nikaUser = { id: 1, name: "Nika" };

describe("database unavailable", () => {
  const db = createDatabase(
    "postgresql://plant:plant@127.0.0.1:1/plant_tracker_test",
  );
  const app = buildTestApp(db);
  const nika = asUser(app, 1);

  afterAll(async () => {
    await app.close();
    await db.$disconnect();
  });

  it.each([
    { name: "a simple query", request: () => nika.get("/plants") },
    {
      name: "a write",
      request: () =>
        nika.post("/plants", { name: "Фікус", wateringIntervalDays: 3 }),
    },
    { name: "the overview read", request: () => nika.get("/overview/today") },
  ])(
    "returns 503 for $name when the connection is refused",
    async ({ request }) => {
      const response = await request();

      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({
        statusCode: 503,
        error: "Service Unavailable",
        message: "Database unavailable",
      });
    },
  );

  it("keeps /health working", async () => {
    const response = await app.inject({ method: "GET", url: "/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: "ok" });
  });
});

describe("plant deleted between the owner check and the change", () => {
  const { db, app } = setupTestApp();
  const nika = asUser(app, 1);
  const plantsRepository = createPlantsRepository({ db });
  const plantsService = createPlantsService({ plantsRepository });

  async function createPlant() {
    const response = await nika.post("/plants", {
      name: "Монстера",
      wateringIntervalDays: 7,
    });
    expect(response.statusCode).toBe(201);
    return response.json();
  }

  function deletingBefore(method) {
    return async (plantId, ...args) => {
      await plantsRepository.delete(plantId);
      return plantsRepository[method](plantId, ...args);
    };
  }

  it("update throws NotFoundError", async () => {
    const plant = await createPlant();
    const racingService = createPlantsService({
      plantsRepository: {
        ...plantsRepository,
        update: deletingBefore("update"),
      },
    });

    await expect(
      inContext(nikaUser, () =>
        racingService.update(plant.id, { name: "Нова" }),
      ),
    ).rejects.toThrow(new NotFoundError("Plant not found"));
  });

  it("delete throws NotFoundError", async () => {
    const plant = await createPlant();
    const racingService = createPlantsService({
      plantsRepository: {
        ...plantsRepository,
        delete: deletingBefore("delete"),
      },
    });

    await expect(
      inContext(nikaUser, () => racingService.remove(plant.id)),
    ).rejects.toThrow(new NotFoundError("Plant not found"));
  });

  it("adding care throws NotFoundError", async () => {
    const plant = await createPlant();
    const careService = createCareService({
      careRepository: createCareRepository({ db }),
      plantsService: {
        async getById(plantId) {
          const found = await plantsService.getById(plantId);
          await plantsRepository.delete(plantId);
          return found;
        },
      },
    });

    await expect(
      inContext(nikaUser, () => careService.add(plant.id, { type: "water" })),
    ).rejects.toThrow(new NotFoundError("Plant not found"));
  });
});

describe("unexpected errors", () => {
  it.each([
    { name: "without a status code", statusCode: undefined },
    { name: "with status code 500", statusCode: 500 },
  ])(
    "returns 500 without details and logs the error $name",
    async ({ statusCode }) => {
      const error = Object.assign(new Error("secret details"), { statusCode });
      const { lines, loggers } = createCapturingLoggers();
      const failingDb = {
        user: {
          findUnique: async () => {
            throw error;
          },
        },
      };
      const app = buildTestApp(failingDb, loggers);

      const response = await asUser(app, 1).get("/plants");
      await app.close();

      expect(response.statusCode).toBe(500);
      expect(response.json()).toEqual({
        statusCode: 500,
        error: "Internal Server Error",
        message: "Internal Server Error",
      });
      expect(lines).toContainEqual(
        expect.objectContaining({
          level: 50,
          msg: "unhandled error",
          err: expect.objectContaining({ message: "secret details" }),
        }),
      );
    },
  );
});

describe("care event deleted between the duplicate and the read", () => {
  const { db, app } = setupTestApp();
  const nika = asUser(app, 1);
  const today = todayInKyiv();

  async function createPlantWithWatering() {
    const plant = await nika.post("/plants", {
      name: "Монстера",
      wateringIntervalDays: 7,
    });
    expect(plant.statusCode).toBe(201);
    const event = await nika.post(`/plants/${plant.json().id}/care`, {
      type: "water",
      date: today,
    });
    expect(event.statusCode).toBe(201);
    return { plant: plant.json(), event: event.json() };
  }

  function repositoryDeletingBeforeRead(deleteBeforeRead) {
    return createCareRepository({
      db: {
        careEvent: {
          create: (args) => db.careEvent.create(args),
          async findUnique(args) {
            await deleteBeforeRead(args.where.plantId_type_date);
            return db.careEvent.findUnique(args);
          },
        },
      },
    });
  }

  it("inserts the event again and returns it as created", async () => {
    const { plant, event } = await createPlantWithWatering();
    const careRepository = repositoryDeletingBeforeRead((where) =>
      db.careEvent.deleteMany({ where }),
    );

    const result = await careRepository.create({
      plantId: plant.id,
      type: "water",
      date: today,
    });

    expect(result).toEqual({
      created: true,
      event: expect.objectContaining({
        plantId: plant.id,
        type: "water",
        date: today,
      }),
    });
    expect(result.event.id).not.toBe(event.id);
    expect(
      await db.careEvent.findMany({ where: { plantId: plant.id } }),
    ).toHaveLength(1);
  });

  it("throws NotFoundError when the plant was deleted too", async () => {
    const { plant } = await createPlantWithWatering();
    const careRepository = repositoryDeletingBeforeRead(() =>
      db.plant.delete({ where: { id: plant.id } }),
    );

    await expect(
      careRepository.create({ plantId: plant.id, type: "water", date: today }),
    ).rejects.toThrow(new NotFoundError("Plant not found"));
  });
});
