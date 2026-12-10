import { createDatabase } from "../../src/db/database.js";

const testPort = "55433";
const testDatabaseName = "plant_tracker_test";

function testDatabaseUrl() {
  const url = new URL(process.env.DATABASE_URL);

  if (url.port !== testPort || url.pathname !== `/${testDatabaseName}`) {
    throw new Error(
      `Tests must use ${testDatabaseName} on port ${testPort}, got ${url.host}${url.pathname}`,
    );
  }

  return url.href;
}

export function createTestDatabase() {
  return createDatabase(testDatabaseUrl());
}

export async function resetDatabase(db) {
  await db.$executeRawUnsafe(
    'TRUNCATE "CareEvent", "Plant" RESTART IDENTITY CASCADE',
  );
}
