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

function lastCareDate(events, plantId, type) {
  const dates = events
    .filter((event) => event.plantId === plantId && event.type === type)
    .map((event) => event.date)
    .sort();
  return dates.length > 0 ? dates[dates.length - 1] : null;
}

function dueItems(plants, events) {
  const items = [];

  for (const plant of plants) {
    for (const { type, intervalField } of careTypes) {
      const interval = plant[intervalField];

      if (interval === null) {
        continue;
      }

      const lastDate = lastCareDate(events, plant.id, type);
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

function countEvents(events, plantId, type) {
  return events.filter(
    (event) => event.plantId === plantId && event.type === type,
  ).length;
}

export function createOverviewService({ plantsService, careService }) {
  async function load() {
    const plants = await plantsService.list();
    const events = [];

    for (const plant of plants) {
      events.push(...(await careService.listForPlant(plant.id)));
    }

    return { plants, events };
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

  return {
    async today(userId) {
      const today = todayInKyiv();
      const { plants, events } = await load(userId);
      const items = dueItems(plants, events);

      return {
        date: today,
        today: items.filter((item) => item.dueDate === today).sort(byDueDate),
        overdue: overdueItems(items, today),
      };
    },

    async stats(userId) {
      const today = todayInKyiv();
      const from = addDays(today, -(statsPeriodDays - 1));
      const { plants, events } = await load(userId);
      const periodEvents = events.filter(
        (event) => event.date >= from && event.date <= today,
      );

      const perPlant = plants.map((plant) => ({
        plantId: plant.id,
        plantName: plant.name,
        water: countEvents(periodEvents, plant.id, "water"),
        fertilize: countEvents(periodEvents, plant.id, "fertilize"),
      }));

      const overduePlantIds = new Set(
        overdueItems(dueItems(plants, events), today).map(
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
