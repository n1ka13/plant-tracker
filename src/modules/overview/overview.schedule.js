import { addDays, daysBetween, toKyivDate } from "../../shared/dates.js";

const careTypes = [
  { type: "water", intervalField: "wateringIntervalDays" },
  { type: "fertilize", intervalField: "fertilizingIntervalDays" },
];

function byDueDate(a, b) {
  return a.dueDate.localeCompare(b.dueDate) || a.plantId - b.plantId;
}

export function findFor(items, plantId, type) {
  return items.find((item) => item.plantId === plantId && item.type === type);
}

export function dueItems(plants, lastDates) {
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

export function todayItems(items, today) {
  return items.filter((item) => item.dueDate === today).sort(byDueDate);
}

export function overdueItems(items, today) {
  return items
    .filter((item) => item.dueDate < today)
    .sort(byDueDate)
    .map((item) => ({
      ...item,
      daysOverdue: daysBetween(item.dueDate, today),
    }));
}
