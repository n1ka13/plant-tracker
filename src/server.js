import { buildApp } from "./app.js";
import { config } from "./config.js";
import { connectDatabase, createDatabase } from "./db/database.js";
import { runWithContext } from "./shared/context.js";
import { createLoggers } from "./shared/logger.js";
import { buildIndexesInBackground, prepareDatabase } from "./startup/steps.js";
import "./startup/missing.js";

const loggers = createLoggers();
const { logger } = loggers.startup;
const db = createDatabase(config.databaseUrl);
const app = buildApp({ version: config.version, loggers, db });

async function start() {
  try {
    await connectDatabase(db);

    if (config.migrateOnStart) {
      await prepareDatabase(db, {
        databaseUrl: config.databaseUrl,
        seed: config.seedOnStart,
      });
    }

    await app.listen({ port: config.port, host: "0.0.0.0" });
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }

  if (config.migrateOnStart) {
    buildIndexesInBackground(db).catch((error) => logger.error(error));
  }
}

async function shutdown(signal) {
  logger.info({ signal }, "shutting down");

  try {
    await app.close();
    await db.$disconnect();
    logger.info("shutdown complete");
    process.exit(0);
  } catch (error) {
    logger.error(error);
    process.exit(1);
  }
}

function onSignal(signal) {
  runWithContext(loggers.startup, () => shutdown(signal));
}

process.once("SIGTERM", onSignal);
process.once("SIGINT", onSignal);

await runWithContext(loggers.startup, start);
