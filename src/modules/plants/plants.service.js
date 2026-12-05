import { NotFoundError } from "../../shared/errors.js";

export function createPlantsService({ plantsRepository }) {
  async function getById(userId, plantId) {
    const plant = await plantsRepository.findById(plantId);

    if (!plant || plant.userId !== userId) {
      throw new NotFoundError("Plant not found");
    }

    return plant;
  }

  return {
    async create(userId, input) {
      return plantsRepository.create({
        userId,
        name: input.name,
        species: input.species ?? null,
        location: input.location ?? null,
        wateringIntervalDays: input.wateringIntervalDays,
        fertilizingIntervalDays: input.fertilizingIntervalDays ?? null,
      });
    },

    async list(userId) {
      return plantsRepository.findByUser(userId);
    },

    getById,

    async update(userId, plantId, input) {
      await getById(userId, plantId);
      return plantsRepository.update(plantId, input);
    },

    async remove(userId, plantId) {
      await getById(userId, plantId);
      await plantsRepository.delete(plantId);
    },
  };
}
