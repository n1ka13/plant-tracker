import { execSync } from "node:child_process";
import { existsSync } from "node:fs";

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
  version: process.env.APP_VERSION ?? readVersion(),
  databaseUrl: process.env.DATABASE_URL,
};
