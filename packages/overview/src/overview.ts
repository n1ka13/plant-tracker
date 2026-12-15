import { addDays } from "./dates.ts";
import { dueItems, findFor, overdueItems, todayItems } from "./schedule.ts";
import type { Overview, OverviewDependencies } from "./types.ts";

const statsPeriodDays = 30;

export function createOverview({
  store,
  calendar,
}: OverviewDependencies): Overview {
  return {
    async today(userId) {
      const today = calendar.today();
      const { plants, lastDates } = await store.loadDue(userId);
      const items = dueItems(plants, lastDates, calendar);

      return {
        date: today,
        today: todayItems(items, today),
        overdue: overdueItems(items, today),
      };
    },

    async stats(userId) {
      const today = calendar.today();
      const from = addDays(today, -(statsPeriodDays - 1));
      const { plants, lastDates, counts } = await store.loadStats(
        userId,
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
        overdueItems(dueItems(plants, lastDates, calendar), today).map(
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
