import { readdir } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { getLogger } from "../shared/context.js";

export async function runDataMigrations(db, directory) {
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".js"))
    .sort();
  const applied = await db.dataMigration.findMany({ select: { name: true } });
  const appliedNames = new Set(applied.map((row) => row.name));

  for (const file of files) {
    if (appliedNames.has(file)) {
      continue;
    }

    const { run } = await import(pathToFileURL(join(directory, file)).href);
    await run(db);
    await db.dataMigration.create({ data: { name: file } });
    getLogger().info({ dataMigration: file }, "data migration applied");
  }
}
