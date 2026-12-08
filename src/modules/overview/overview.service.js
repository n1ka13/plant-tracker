import { getUser } from "../../shared/context.js";
import {
  addDays,
  daysBetween,
  toKyivDate,
  todayInKyiv,
} from "../../shared/dates.js";

const careTypes = [
  { type: "water", intervalField: "wateringIntervalDays" },
  { type: "fertilize", intervalField: "fertilizingIntervalDays" },
];

const statsPeriodDays = 30;

function findFor(items, plantId, type) {
  return items.find((item) => item.plantId === plantId && item.type === type);
}

function dueItems(plants, lastDates) {
  const items = [];

  for (const plant of plants) {
    for (const { type, intervalField } of careTypes) {
      const interval = plant[intervalField];

      if (interval === null) {
        continue;
      }

      const lastDate = findFor(lastDates, plant.id, type)?.date;
      const dueDate = lastDate
        ? addDays(lastDate, interval)
        : toKyivDate(plant.createdAt);

      items.push({ plantId: plant.id, plantName: plant.name, type, dueDate });
    }
  }

  return items;
}

function byDueDate(a, b) {
  return a.dueDate.localeCompare(b.dueDate) || a.plantId - b.plantId;
}

function overdueItems(items, today) {
  return items
    .filter((item) => item.dueDate < today)
    .sort(byDueDate)
    .map((item) => ({
      ...item,
      daysOverdue: daysBetween(item.dueDate, today),
    }));
}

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
        today: items.filter((item) => item.dueDate === today).sort(byDueDate),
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
