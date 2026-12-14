const batchSize = 500;

export async function run(db) {
  let updated;

  do {
    updated = await db.$executeRaw`
      UPDATE "Plant"
      SET
        "species" = CASE WHEN "species" ~ '^[[:space:]]*$' THEN NULL ELSE "species" END,
        "location" = CASE WHEN "location" ~ '^[[:space:]]*$' THEN NULL ELSE "location" END
      WHERE "id" IN (
        SELECT "id" FROM "Plant"
        WHERE "species" ~ '^[[:space:]]*$' OR "location" ~ '^[[:space:]]*$'
        LIMIT ${batchSize}
      )`;
  } while (updated > 0);
}
