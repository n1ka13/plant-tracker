import { NotFoundError } from "../../shared/errors.js";

function plantNotFound(error) {
  if (error.code === "P2025") {
    return new NotFoundError("Plant not found");
  }

  return error;
}

export function createPlantsRepository({ db }) {
  return {
    async create(data) {
      return db.plant.create({ data });
    },

    async findByUser(userId) {
      return db.plant.findMany({ where: { userId }, orderBy: { id: "asc" } });
    },

    async findById(id) {
      return db.plant.findUnique({ where: { id } });
    },

    async update(id, data) {
      try {
        return await db.plant.update({ where: { id }, data });
      } catch (error) {
        throw plantNotFound(error);
      }
    },

    async delete(id) {
      try {
        await db.plant.delete({ where: { id } });
      } catch (error) {
        throw plantNotFound(error);
      }
    },
  };
}
