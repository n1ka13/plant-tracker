const repeatableRead = { isolationLevel: "RepeatableRead" };

function toDbDate(date) {
  return new Date(`${date}T00:00:00Z`);
}

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

async function readPlantsAndLastDates(tx, userId) {
  const plants = await tx.plant.findMany({
    where: { userId },
    orderBy: { id: "asc" },
  });
  const groups = await tx.careEvent.groupBy({
    by: ["plantId", "type"],
    where: { plantId: { in: plants.map((plant) => plant.id) } },
    _max: { date: true },
  });

  return {
    plants,
    lastDates: groups.map((group) => ({
      plantId: group.plantId,
      type: group.type,
      date: toDateString(group._max.date),
    })),
  };
}

export function createOverviewRepository({ db }) {
  return {
    async loadDue(userId) {
      return db.$transaction(
        (tx) => readPlantsAndLastDates(tx, userId),
        repeatableRead,
      );
    },

    async loadStats(userId, from, to) {
      return db.$transaction(async (tx) => {
        const { plants, lastDates } = await readPlantsAndLastDates(tx, userId);
        const groups = await tx.careEvent.groupBy({
          by: ["plantId", "type"],
          where: {
            plantId: { in: plants.map((plant) => plant.id) },
            date: { gte: toDbDate(from), lte: toDbDate(to) },
          },
          _count: { _all: true },
        });

        return {
          plants,
          lastDates,
          counts: groups.map((group) => ({
            plantId: group.plantId,
            type: group.type,
            count: group._count._all,
          })),
        };
      }, repeatableRead);
    },
  };
}
