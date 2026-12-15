const careTypes = [
  { type: "water", last: "lastWater", count: "waterCount" },
  { type: "fertilize", last: "lastFertilize", count: "fertilizeCount" },
];

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

function toPlants(rows) {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    wateringIntervalDays: row.wateringIntervalDays,
    fertilizingIntervalDays: row.fertilizingIntervalDays,
    createdAt: row.createdAt,
  }));
}

function toLastDates(rows) {
  return rows.flatMap((row) =>
    careTypes
      .filter(({ last }) => row[last] !== null)
      .map(({ type, last }) => ({
        plantId: row.id,
        type,
        date: toDateString(row[last]),
      })),
  );
}

function toCounts(rows) {
  return rows.flatMap((row) =>
    careTypes.map(({ type, count }) => ({
      plantId: row.id,
      type,
      count: row[count],
    })),
  );
}

export function createOverviewRepository({ db }) {
  return {
    async loadDue(userId) {
      const rows = await db.$queryRaw`
        SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize"
        FROM "Plant" p
        WHERE p."userId" = ${userId}
        ORDER BY p.id`;

      return { plants: toPlants(rows), lastDates: toLastDates(rows) };
    },

    async loadStats(userId, from, to) {
      const rows = await db.$queryRaw`
        SELECT p.id, p.name, p."wateringIntervalDays", p."fertilizingIntervalDays", p."createdAt",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'water') AS "lastWater",
          (SELECT max(e.date) FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'fertilize') AS "lastFertilize",
          (SELECT count(*)::int FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'water'
              AND e.date BETWEEN ${from}::date AND ${to}::date) AS "waterCount",
          (SELECT count(*)::int FROM "CareEvent" e
            WHERE e."plantId" = p.id AND e.type = 'fertilize'
              AND e.date BETWEEN ${from}::date AND ${to}::date) AS "fertilizeCount"
        FROM "Plant" p
        WHERE p."userId" = ${userId}
        ORDER BY p.id`;

      return {
        plants: toPlants(rows),
        lastDates: toLastDates(rows),
        counts: toCounts(rows),
      };
    },
  };
}
