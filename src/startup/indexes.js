import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { getLogger } from "../shared/context.js";

const indexNamePattern = /IF NOT EXISTS\s+"([^"]+)"/i;

async function isInvalid(db, name) {
  const rows = await db.$queryRaw`
    SELECT i.indisvalid AS valid
    FROM pg_index i
    JOIN pg_class c ON c.oid = i.indexrelid
    WHERE c.relname = ${name}`;

  return rows.length > 0 && !rows[0].valid;
}

async function createIndex(db, sql) {
  const name = sql.match(indexNamePattern)?.[1];

  if (!name) {
    throw new Error("Index script must use IF NOT EXISTS with a quoted name");
  }

  if (await isInvalid(db, name)) {
    getLogger().warn({ index: name }, "dropping invalid index");
    await db.$executeRawUnsafe(`DROP INDEX CONCURRENTLY IF EXISTS "${name}"`);
  }

  await db.$executeRawUnsafe(sql);
  return name;
}

export async function createIndexes(db, directory) {
  const files = (await readdir(directory))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    try {
      const sql = await readFile(join(directory, file), "utf8");
      const name = await createIndex(db, sql);
      getLogger().info({ index: name }, "index ready");
    } catch (error) {
      getLogger().error({ err: error, indexScript: file }, "index failed");
    }
  }
}
