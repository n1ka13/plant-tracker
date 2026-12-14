import { getUser } from "../../shared/context.js";
import { NotFoundError } from "../../shared/errors.js";

const optionalTextFields = ["species", "location"];

function blankToNull(value) {
  return typeof value === "string" && value.trim() === "" ? null : value;
}

function normalize(input) {
  const data = { ...input };

  for (const field of optionalTextFields) {
    if (field in data) {
      data[field] = blankToNull(data[field]);
    }
  }

  return data;
}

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
      const data = normalize(input);

      return plantsRepository.create({
        userId: getUser().id,
        name: data.name,
        species: data.species ?? null,
        location: data.location ?? null,
        wateringIntervalDays: data.wateringIntervalDays,
        fertilizingIntervalDays: data.fertilizingIntervalDays ?? null,
      });
    },

    async list() {
      return plantsRepository.findByUser(getUser().id);
    },

    getById,

    async update(plantId, input) {
      await getById(plantId);
      return plantsRepository.update(plantId, normalize(input));
    },

    async remove(plantId) {
      await getById(plantId);
      await plantsRepository.delete(plantId);
    },
  };
}
