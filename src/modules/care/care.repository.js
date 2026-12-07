import { NotFoundError } from "../../shared/errors.js";

function toDbDate(date) {
  return new Date(`${date}T00:00:00Z`);
}

function toEvent(row) {
  return { ...row, date: row.date.toISOString().slice(0, 10) };
}

const newestFirst = [{ date: "desc" }, { id: "desc" }];

export function createCareRepository({ db }) {
  return {
    async create({ plantId, type, date }) {
      const data = { plantId, type, date: toDbDate(date) };

      try {
        return {
          event: toEvent(await db.careEvent.create({ data })),
          created: true,
        };
      } catch (error) {
        if (error.code === "P2002") {
          const existing = await db.careEvent.findUnique({
            where: { plantId_type_date: data },
          });
          return { event: toEvent(existing), created: false };
        }

        if (error.code === "P2003") {
          throw new NotFoundError("Plant not found");
        }

        throw error;
      }
    },

    async findByPlant(plantId) {
      const rows = await db.careEvent.findMany({
        where: { plantId },
        orderBy: newestFirst,
      });
      return rows.map(toEvent);
    },

    async findByPlants(plantIds) {
      const rows = await db.careEvent.findMany({
        where: { plantId: { in: plantIds } },
        orderBy: newestFirst,
      });
      return rows.map(toEvent);
    },

    async deleteFromPlant(plantId, eventId) {
      const { count } = await db.careEvent.deleteMany({
        where: { id: eventId, plantId },
      });
      return count > 0;
    },
  };
}
