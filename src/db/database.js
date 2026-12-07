import { setTimeout as sleep } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/index.js";

const connectionTimeoutMs = 5000;
const connectAttempts = 5;
const retryDelayMs = 1000;

export function createDatabase(databaseUrl) {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: connectionTimeoutMs,
  });
  return new PrismaClient({ adapter });
}

export async function connectDatabase(db, log) {
  for (let attempt = 1; attempt <= connectAttempts; attempt++) {
    try {
      const [{ now }] = await db.$queryRaw`SELECT now()`;
      log.info({ attempt, now }, "database connected");
      return;
    } catch (error) {
      log.warn({ attempt, err: error }, "database connection failed");

      if (attempt === connectAttempts) {
        throw error;
      }

      await sleep(retryDelayMs);
    }
  }
}
