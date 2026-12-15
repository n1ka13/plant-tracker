import { addDays, daysBetween } from "./dates.ts";
import type {
  Calendar,
  CareType,
  DueItem,
  IsoDate,
  LastCare,
  OverdueItem,
  OverviewPlant,
} from "./types.ts";

const careTypes: {
  type: CareType;
  interval: (plant: OverviewPlant) => number | null;
}[] = [
  { type: "water", interval: (plant) => plant.wateringIntervalDays },
  { type: "fertilize", interval: (plant) => plant.fertilizingIntervalDays },
];

function byDueDate(a: DueItem, b: DueItem): number {
  return a.dueDate.localeCompare(b.dueDate) || a.plantId - b.plantId;
}

export function findFor<T extends { plantId: number; type: CareType }>(
  items: T[],
  plantId: number,
  type: CareType,
): T | undefined {
  return items.find((item) => item.plantId === plantId && item.type === type);
}

export function dueItems(
  plants: OverviewPlant[],
  lastDates: LastCare[],
  calendar: Calendar,
): DueItem[] {
  const items: DueItem[] = [];

  for (const plant of plants) {
    for (const { type, interval } of careTypes) {
      const days = interval(plant);

      if (days === null) {
        continue;
      }

      const lastDate = findFor(lastDates, plant.id, type)?.date;
      const dueDate = lastDate
        ? addDays(lastDate, days)
        : calendar.dateOf(plant.createdAt);

      items.push({ plantId: plant.id, plantName: plant.name, type, dueDate });
    }
  }

  return items;
}

export function todayItems(items: DueItem[], today: IsoDate): DueItem[] {
  return items.filter((item) => item.dueDate === today).sort(byDueDate);
}

export function overdueItems(items: DueItem[], today: IsoDate): OverdueItem[] {
  return items
    .filter((item) => item.dueDate < today)
    .sort(byDueDate)
    .map((item) => ({
      ...item,
      daysOverdue: daysBetween(item.dueDate, today),
    }));
}
