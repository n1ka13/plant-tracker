import { NotFoundError, ValidationError } from "../../shared/errors.js";
import { todayInKyiv } from "../../shared/dates.js";

export function createCareService({ careRepository, plantsService }) {
  return {
    async add(userId, plantId, { type, date }) {
      await plantsService.getById(userId, plantId);

      const today = todayInKyiv();
      const eventDate = date ?? today;

      if (eventDate > today) {
        throw new ValidationError("Date cannot be in the future");
      }

      const existing = await careRepository.findOne({
        plantId,
        type,
        date: eventDate,
      });

      if (existing) {
        return { event: existing, created: false };
      }

      const event = await careRepository.create({
        plantId,
        type,
        date: eventDate,
      });
      return { event, created: true };
    },

    async listForPlant(userId, plantId) {
      await plantsService.getById(userId, plantId);
      return careRepository.findByPlants([plantId]);
    },

    async listForPlants(plantIds) {
      return careRepository.findByPlants(plantIds);
    },

    async remove(userId, plantId, eventId) {
      await plantsService.getById(userId, plantId);

      const event = await careRepository.findById(eventId);

      if (!event || event.plantId !== plantId) {
        throw new NotFoundError("Care event not found");
      }

      await careRepository.delete(eventId);
    },
  };
}
