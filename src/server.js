import { buildApp } from "./app.js";
import { config } from "./config.js";
import { connectDatabase, createDatabase } from "./db/database.js";

const app = buildApp({ version: config.version, logger: true });
const db = createDatabase(config.databaseUrl);

try {
  await connectDatabase(db, app.log);
  await app.listen({ port: config.port, host: "0.0.0.0" });
} catch (error) {
  app.log.error(error);
  process.exit(1);
}
