import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { createIndexes } from "../../src/startup/indexes.js";
import { inContext } from "../helpers/context.js";
import { createTestDatabase } from "../helpers/database.js";

const directory = fileURLToPath(
  new URL("../../prisma/indexes", import.meta.url),
);
const indexName = "CareEvent_plantId_date_id_idx";

describe("indexes", () => {
  const db = createTestDatabase();

  function run(dir = directory) {
    return inContext(null, () => createIndexes(db, dir));
  }

  async function indexState() {
    const rows = await db.$queryRaw`
      SELECT i.indisvalid AS valid
      FROM pg_index i
      JOIN pg_class c ON c.oid = i.indexrelid
      WHERE c.relname = ${indexName}`;

    return rows[0] ?? null;
  }

  beforeEach(async () => {
    await db.$executeRawUnsafe(`DROP INDEX IF EXISTS "${indexName}"`);
  });

  afterAll(async () => {
    await run();
    await db.$disconnect();
  });

  it("creates the history index for care events", async () => {
    await run();

    expect(await indexState()).toEqual({ valid: true });
  });

  it("does nothing when the index already exists", async () => {
    await run();
    await run();

    expect(await indexState()).toEqual({ valid: true });
  });

  it("recreates an invalid index", async () => {
    await run();
    await db.$executeRaw`
      UPDATE pg_index SET indisvalid = false
      WHERE indexrelid = (SELECT oid FROM pg_class WHERE relname = ${indexName})`;

    await run();

    expect(await indexState()).toEqual({ valid: true });
  });

  it("logs a failing script and goes on to the next one", async () => {
    const dir = await mkdtemp(join(tmpdir(), "indexes-"));

    try {
      await writeFile(
        join(dir, "001-broken.sql"),
        'CREATE INDEX CONCURRENTLY IF NOT EXISTS "broken_idx" ON "NoSuchTable" ("id");',
      );
      await writeFile(
        join(dir, "002-no-name.sql"),
        'CREATE INDEX CONCURRENTLY "x" ON "Plant" ("id");',
      );
      await writeFile(
        join(dir, "003-good.sql"),
        `CREATE INDEX CONCURRENTLY IF NOT EXISTS "${indexName}" ON "CareEvent" ("plantId", "date" DESC, "id" DESC);`,
      );

      await expect(run(dir)).resolves.toBeUndefined();
      expect(await indexState()).toEqual({ valid: true });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
