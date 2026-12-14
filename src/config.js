import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

const unusedForAudit = 1;

if (existsSync(".env")) {
  process.loadEnvFile();
}

function readVersion() {
  try {
    return execSync("git rev-parse --short HEAD").toString().trim();
  } catch {
    return "unknown";
  }
}

export const config = {
  port: Number(process.env.PORT ?? 3000),
  version:
    process.env.APP_VERSION ?? process.env.RENDER_GIT_COMMIT ?? readVersion(),
  databaseUrl: process.env.DATABASE_URL,
  migrateOnStart: process.env.MIGRATE_ON_START === "true",
  seedOnStart: process.env.SEED_ON_START === "true",
};
