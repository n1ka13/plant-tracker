import { getUser } from "../../shared/context.js";
import { addDays, todayInKyiv } from "../../shared/dates.js";
import {
  dueItems,
  findFor,
  overdueItems,
  todayItems,
} from "./overview.schedule.js";

const statsPeriodDays = 30;

export function createOverviewService({ overviewRepository }) {
  return {
    async today() {
      const today = todayInKyiv();
      const { plants, lastDates } = await overviewRepository.loadDue(
        getUser().id,
      );
      const items = dueItems(plants, lastDates);

      return {
        date: today,
        today: todayItems(items, today),
        overdue: overdueItems(items, today),
      };
    },

    async stats() {
      const today = todayInKyiv();
      const from = addDays(today, -(statsPeriodDays - 1));
      const { plants, lastDates, counts } = await overviewRepository.loadStats(
        getUser().id,
        from,
        today,
      );

      const perPlant = plants.map((plant) => ({
        plantId: plant.id,
        plantName: plant.name,
        water: findFor(counts, plant.id, "water")?.count ?? 0,
        fertilize: findFor(counts, plant.id, "fertilize")?.count ?? 0,
      }));

      const overduePlantIds = new Set(
        overdueItems(dueItems(plants, lastDates), today).map(
          (item) => item.plantId,
        ),
      );

      return {
        from,
        to: today,
        totals: {
          water: perPlant.reduce((sum, plant) => sum + plant.water, 0),
          fertilize: perPlant.reduce((sum, plant) => sum + plant.fertilize, 0),
        },
        plants: perPlant,
        overdueCount: overduePlantIds.size,
      };
    },
  };
}
