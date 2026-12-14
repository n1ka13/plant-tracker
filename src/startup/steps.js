import { join } from "node:path";
import { getLogger } from "../shared/context.js";
import { runCommand } from "./commands.js";
import { runDataMigrations } from "./data-migrations.js";
import { createIndexes } from "./indexes.js";

const prismaCli = join("node_modules", ".bin", "prisma");

function withLockTimeout(databaseUrl) {
  const url = new URL(databaseUrl);
  url.searchParams.set("options", "-c lock_timeout=5s");
  return url.href;
}

export async function prepareDatabase(db, { databaseUrl, seed }) {
  getLogger().info("applying schema migrations");
  await runCommand(prismaCli, ["migrate", "deploy"], {
    DATABASE_URL: withLockTimeout(databaseUrl),
  });

  getLogger().info("applying data migrations");
  await runDataMigrations(db, join("prisma", "data-migrations"));

  if (seed) {
    getLogger().info("seeding");
    await runCommand(process.execPath, [join("prisma", "seed.js")], {
      DATABASE_URL: databaseUrl,
    });
  }
}

export function buildIndexesInBackground(db) {
  return createIndexes(db, join("prisma", "indexes"));
}
