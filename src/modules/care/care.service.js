import { NotFoundError, ValidationError } from "../../shared/errors.js";
import { todayInKyiv } from "../../shared/dates.js";

export function createCareService({ careRepository, plantsService }) {
  return {
    async add(plantId, { type, date }) {
      await plantsService.getById(plantId);

      const today = todayInKyiv();
      const eventDate = date ?? today;

      if (eventDate > today) {
        throw new ValidationError("Date cannot be in the future");
      }

      return careRepository.create({ plantId, type, date: eventDate });
    },

    async listForPlant(plantId) {
      await plantsService.getById(plantId);
      return careRepository.findByPlant(plantId);
    },

    async listForPlants(plantIds) {
      return careRepository.findByPlants(plantIds);
    },

    async remove(plantId, eventId) {
      await plantsService.getById(plantId);

      const deleted = await careRepository.deleteFromPlant(plantId, eventId);

      if (!deleted) {
        throw new NotFoundError("Care event not found");
      }
    },
  };
}
