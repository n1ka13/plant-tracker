import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { runDataMigrations } from "../../src/startup/data-migrations.js";
import { inContext } from "../helpers/context.js";
import { createTestDatabase, resetDatabase } from "../helpers/database.js";

const directory = fileURLToPath(
  new URL("../../prisma/data-migrations", import.meta.url),
);

describe("data migrations", () => {
  const db = createTestDatabase();

  function runAll() {
    return inContext(null, () => runDataMigrations(db, directory));
  }

  async function insertPlant(species, location) {
    await db.$executeRaw`
      INSERT INTO "Plant" ("userId", "name", "wateringIntervalDays", "species", "location")
      VALUES (1, 'Фікус', 3, ${species}, ${location})`;
  }

  beforeEach(async () => {
    await resetDatabase(db);
    await db.$executeRaw`DELETE FROM "_data_migrations"`;
  });

  afterAll(async () => {
    await db.$disconnect();
  });

  it("turns blank species and location into null (rule 22)", async () => {
    await insertPlant("", "  ");
    await insertPlant("Ficus", "кухня");

    await runAll();

    const plants = await db.plant.findMany({
      orderBy: { id: "asc" },
      select: { species: true, location: true },
    });
    expect(plants).toEqual([
      { species: null, location: null },
      { species: "Ficus", location: "кухня" },
    ]);
  });

  it("updates more rows than one batch", async () => {
    await db.$executeRaw`
      INSERT INTO "Plant" ("userId", "name", "wateringIntervalDays", "species")
      SELECT 1, 'Рослина ' || n, 7, '' FROM generate_series(1, 1201) AS n`;

    await runAll();

    expect(await db.plant.count({ where: { species: "" } })).toBe(0);
    expect(await db.plant.count({ where: { species: null } })).toBe(1201);
  });

  it("records applied scripts and skips them on the next run", async () => {
    await runAll();
    await insertPlant("", null);

    await runAll();

    const applied = await db.dataMigration.findMany();
    expect(applied.map((row) => row.name)).toEqual([
      "001-empty-strings-to-null.js",
    ]);
    expect((await db.plant.findFirst()).species).toBe("");
  });
});
