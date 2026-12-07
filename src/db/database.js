import { setTimeout as sleep } from "node:timers/promises";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/index.js";
import { getLogger } from "../shared/context.js";
import { DatabaseUnavailableError } from "../shared/errors.js";

const connectionTimeoutMs = 5000;
const connectAttempts = 5;
const retryDelayMs = 1000;

const unavailableCodes = new Set([
  "P1001",
  "P1002",
  "P1008",
  "P1017",
  "P2024",
  "P2028",
  "ECONNREFUSED",
  "ECONNRESET",
  "ETIMEDOUT",
]);
const unavailableKinds = new Set([
  "DatabaseNotReachable",
  "ConnectionClosed",
  "SocketTimeout",
]);

function isUnavailable(error) {
  return (
    unavailableCodes.has(error.code) ||
    unavailableKinds.has(error.meta?.driverAdapterError?.cause?.kind) ||
    /connection timeout|connection terminated/i.test(error.message)
  );
}

function toDatabaseError(error) {
  return isUnavailable(error)
    ? new DatabaseUnavailableError({ cause: error })
    : error;
}

function countRows(result) {
  if (Array.isArray(result)) {
    return result.length;
  }

  if (typeof result === "number") {
    return result;
  }

  if (result && typeof result.count === "number") {
    return result.count;
  }

  return result ? 1 : 0;
}

const queryLogging = {
  query: {
    async $allOperations({ model, operation, args, query }) {
      const logger = getLogger();
      const startedAt = performance.now();

      try {
        const result = await query(args);
        const durationMs = Math.round(performance.now() - startedAt);
        logger?.info(
          { model, operation, durationMs, rows: countRows(result) },
          "db query",
        );
        return result;
      } catch (error) {
        const durationMs = Math.round(performance.now() - startedAt);
        logger?.error(
          { model, operation, durationMs, err: error },
          "db query failed",
        );
        throw toDatabaseError(error);
      }
    },
  },
};

export function createDatabase(databaseUrl) {
  const adapter = new PrismaPg({
    connectionString: databaseUrl,
    connectionTimeoutMillis: connectionTimeoutMs,
  });
  const client = new PrismaClient({ adapter }).$extends(queryLogging);

  async function transaction(callback, options) {
    try {
      return await client.$transaction(callback, options);
    } catch (error) {
      if (!(error instanceof DatabaseUnavailableError)) {
        getLogger()?.error({ err: error }, "db transaction failed");
      }
      throw toDatabaseError(error);
    }
  }

  return new Proxy(client, {
    get: (target, property) =>
      property === "$transaction" ? transaction : Reflect.get(target, property),
  });
}

export async function connectDatabase(db) {
  const logger = getLogger();

  for (let attempt = 1; attempt <= connectAttempts; attempt++) {
    try {
      const [{ now }] = await db.$queryRaw`SELECT now()`;
      logger.info({ attempt, now }, "database connected");
      return;
    } catch (error) {
      logger.warn({ attempt, err: error }, "database connection failed");

      if (attempt === connectAttempts) {
        throw error;
      }

      await sleep(retryDelayMs);
    }
  }
}
