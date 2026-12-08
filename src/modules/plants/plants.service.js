import { getUser } from "../../shared/context.js";
import { NotFoundError } from "../../shared/errors.js";

export function createPlantsService({ plantsRepository }) {
  async function getById(plantId) {
    const plant = await plantsRepository.findById(plantId);

    if (!plant || plant.userId !== getUser().id) {
      throw new NotFoundError("Plant not found");
    }

    return plant;
  }

  return {
    async create(input) {
      return plantsRepository.create({
        userId: getUser().id,
        name: input.name,
        species: input.species ?? null,
        location: input.location ?? null,
        wateringIntervalDays: input.wateringIntervalDays,
        fertilizingIntervalDays: input.fertilizingIntervalDays ?? null,
      });
    },

    async list() {
      return plantsRepository.findByUser(getUser().id);
    },

    getById,

    async update(plantId, input) {
      await getById(plantId);
      return plantsRepository.update(plantId, input);
    },

    async remove(plantId) {
      await getById(plantId);
      await plantsRepository.delete(plantId);
    },
  };
}
