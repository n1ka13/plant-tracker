import pg from "pg";

const loadDatabaseName = "plant_tracker_load";

export function loadDatabaseUrl() {
  const databaseUrl = process.env.DATABASE_URL;
  const url = new URL(databaseUrl);

  if (url.pathname !== `/${loadDatabaseName}`) {
    throw new Error(
      `Load scripts must use ${loadDatabaseName}, got ${url.pathname}`,
    );
  }

  return databaseUrl;
}

export async function openLoadDatabase(databaseUrl) {
  const client = new pg.Client({ connectionString: databaseUrl });
  await client.connect();

  return {
    async users() {
      const { rows } = await client.query(
        'SELECT "userId" AS "userId", array_agg(id ORDER BY id) AS "plantIds" FROM "Plant" GROUP BY "userId" ORDER BY "userId"',
      );
      return rows.map((row) => ({ id: row.userId, plantIds: row.plantIds }));
    },

    async removeCareFrom(date) {
      const { rowCount } = await client.query(
        'DELETE FROM "CareEvent" WHERE date >= $1::date',
        [date],
      );
      return rowCount;
    },

    async close() {
      await client.end();
    },
  };
}
