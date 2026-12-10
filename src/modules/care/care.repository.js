import { NotFoundError } from "../../shared/errors.js";

function toDbDate(date) {
  return new Date(`${date}T00:00:00Z`);
}

function toEvent(row) {
  return { ...row, date: row.date.toISOString().slice(0, 10) };
}

const newestFirst = [{ date: "desc" }, { id: "desc" }];

export function createCareRepository({ db }) {
  async function insert(data) {
    try {
      return toEvent(await db.careEvent.create({ data }));
    } catch (error) {
      if (error.code === "P2003") {
        throw new NotFoundError("Plant not found");
      }

      throw error;
    }
  }

  return {
    async create({ plantId, type, date }) {
      const data = { plantId, type, date: toDbDate(date) };

      try {
        return { event: await insert(data), created: true };
      } catch (error) {
        if (error.code !== "P2002") {
          throw error;
        }
      }

      const existing = await db.careEvent.findUnique({
        where: { plantId_type_date: data },
      });

      if (existing) {
        return { event: toEvent(existing), created: false };
      }

      return { event: await insert(data), created: true };
    },

    async findByPlant(plantId) {
      const rows = await db.careEvent.findMany({
        where: { plantId },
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
