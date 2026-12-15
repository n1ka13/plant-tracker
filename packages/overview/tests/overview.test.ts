import { describe, expect, it } from "vitest";
import { createZonedCalendar } from "../src/calendar.ts";
import { createOverview } from "../src/overview.ts";
import type {
  Calendar,
  DueData,
  IsoDate,
  OverviewStore,
  StatsData,
} from "../src/types.ts";

const today = "2026-12-05";
const calendar: Calendar = {
  today: () => today,
  dateOf: createZonedCalendar("Europe/Kyiv").dateOf,
};

const due: DueData = {
  plants: [
    {
      id: 1,
      name: "Монстера",
      wateringIntervalDays: 7,
      fertilizingIntervalDays: 30,
      createdAt: new Date("2026-10-01T10:00:00Z"),
    },
    {
      id: 2,
      name: "Фікус",
      wateringIntervalDays: 3,
      fertilizingIntervalDays: null,
      createdAt: new Date("2026-10-01T10:00:00Z"),
    },
  ],
  lastDates: [
    { plantId: 1, type: "water", date: "2026-11-28" },
    { plantId: 1, type: "fertilize", date: "2026-11-30" },
    { plantId: 2, type: "water", date: "2026-11-30" },
  ],
};

function fakeStore(stats: StatsData) {
  const calls: unknown[][] = [];
  const store: OverviewStore = {
    async loadDue(userId: number) {
      calls.push(["loadDue", userId]);
      return due;
    },
    async loadStats(userId: number, from: IsoDate, to: IsoDate) {
      calls.push(["loadStats", userId, from, to]);
      return stats;
    },
  };

  return { store, calls };
}

describe("createOverview", () => {
  it("builds today and overdue lists from the store data", async () => {
    const { store, calls } = fakeStore({ ...due, counts: [] });
    const overview = createOverview({ store, calendar });

    expect(await overview.today(42)).toEqual({
      date: today,
      today: [
        { plantId: 1, plantName: "Монстера", type: "water", dueDate: today },
      ],
      overdue: [
        {
          plantId: 2,
          plantName: "Фікус",
          type: "water",
          dueDate: "2026-12-03",
          daysOverdue: 2,
        },
      ],
    });
    expect(calls).toEqual([["loadDue", 42]]);
  });

  it("asks the store for 30 days of stats and sums them", async () => {
    const { store, calls } = fakeStore({
      ...due,
      counts: [
        { plantId: 1, type: "water", count: 4 },
        { plantId: 1, type: "fertilize", count: 1 },
        { plantId: 2, type: "water", count: 9 },
      ],
    });
    const overview = createOverview({ store, calendar });

    expect(await overview.stats(42)).toEqual({
      from: "2026-11-06",
      to: today,
      totals: { water: 13, fertilize: 1 },
      plants: [
        { plantId: 1, plantName: "Монстера", water: 4, fertilize: 1 },
        { plantId: 2, plantName: "Фікус", water: 9, fertilize: 0 },
      ],
      overdueCount: 1,
    });
    expect(calls).toEqual([["loadStats", 42, "2026-11-06", today]]);
  });
});
