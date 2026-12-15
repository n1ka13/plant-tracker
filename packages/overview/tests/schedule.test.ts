import { describe, expect, it } from "vitest";
import { createZonedCalendar } from "../src/calendar.ts";
import {
  dueItems,
  findFor,
  overdueItems,
  todayItems,
} from "../src/schedule.ts";
import type {
  CareType,
  DueItem,
  LastCare,
  OverviewPlant,
} from "../src/types.ts";

const kyiv = createZonedCalendar("Europe/Kyiv");

function plant(overrides: Partial<OverviewPlant> = {}): OverviewPlant {
  return {
    id: 1,
    name: "Монстера",
    wateringIntervalDays: 7,
    fertilizingIntervalDays: null,
    createdAt: new Date("2026-12-01T10:00:00Z"),
    ...overrides,
  };
}

function item(plantId: number, type: CareType, dueDate: string): DueItem {
  return { plantId, plantName: `plant ${plantId}`, type, dueDate };
}

describe("findFor", () => {
  const items: { plantId: number; type: CareType; count: number }[] = [
    { plantId: 1, type: "water", count: 3 },
    { plantId: 1, type: "fertilize", count: 1 },
    { plantId: 2, type: "water", count: 5 },
  ];

  it("finds the item with the same plant and type", () => {
    expect(findFor(items, 1, "fertilize")).toEqual(items[1]);
    expect(findFor(items, 2, "water")).toEqual(items[2]);
  });

  it("returns undefined when only the plant or only the type matches", () => {
    expect(findFor(items, 2, "fertilize")).toBeUndefined();
    expect(findFor(items, 3, "water")).toBeUndefined();
  });
});

describe("dueItems", () => {
  it("returns nothing when there are no plants", () => {
    expect(dueItems([], [], kyiv)).toEqual([]);
  });

  it("skips fertilizing when the interval is null", () => {
    expect(
      dueItems([plant({ fertilizingIntervalDays: null })], [], kyiv),
    ).toEqual([
      {
        plantId: 1,
        plantName: "Монстера",
        type: "water",
        dueDate: "2026-12-01",
      },
    ]);
  });

  it("uses the creation date for every type without care events", () => {
    expect(
      dueItems([plant({ fertilizingIntervalDays: 30 })], [], kyiv),
    ).toEqual([
      {
        plantId: 1,
        plantName: "Монстера",
        type: "water",
        dueDate: "2026-12-01",
      },
      {
        plantId: 1,
        plantName: "Монстера",
        type: "fertilize",
        dueDate: "2026-12-01",
      },
    ]);
  });

  it.each([
    { createdAt: "2026-12-04T22:30:00Z", dueDate: "2026-12-05" },
    { createdAt: "2026-06-30T21:30:00Z", dueDate: "2026-07-01" },
    { createdAt: "2026-06-30T20:30:00Z", dueDate: "2026-06-30" },
  ])(
    "takes the creation date in Kyiv: $createdAt → $dueDate",
    ({ createdAt, dueDate }) => {
      const [water] = dueItems(
        [plant({ createdAt: new Date(createdAt) })],
        [],
        kyiv,
      );

      expect(water.dueDate).toBe(dueDate);
    },
  );

  it.each([
    { last: "2026-12-01", interval: 7, dueDate: "2026-12-08" },
    { last: "2026-12-28", interval: 7, dueDate: "2027-01-04" },
    { last: "2027-02-25", interval: 5, dueDate: "2027-03-02" },
    { last: "2028-02-27", interval: 2, dueDate: "2028-02-29" },
    { last: "2026-10-20", interval: 10, dueDate: "2026-10-30" },
  ])(
    "adds the interval to the last date: $last + $interval → $dueDate",
    ({ last, interval, dueDate }) => {
      const [water] = dueItems(
        [plant({ wateringIntervalDays: interval })],
        [{ plantId: 1, type: "water", date: last }],
        kyiv,
      );

      expect(water.dueDate).toBe(dueDate);
    },
  );

  it("uses only the last date of the same plant and type", () => {
    const plants = [
      plant({ id: 1, fertilizingIntervalDays: 30 }),
      plant({ id: 2, name: "Фікус", wateringIntervalDays: 3 }),
    ];
    const lastDates: LastCare[] = [
      { plantId: 1, type: "water", date: "2026-12-03" },
      { plantId: 2, type: "fertilize", date: "2026-12-02" },
    ];

    expect(dueItems(plants, lastDates, kyiv)).toEqual([
      {
        plantId: 1,
        plantName: "Монстера",
        type: "water",
        dueDate: "2026-12-10",
      },
      {
        plantId: 1,
        plantName: "Монстера",
        type: "fertilize",
        dueDate: "2026-12-01",
      },
      { plantId: 2, plantName: "Фікус", type: "water", dueDate: "2026-12-01" },
    ]);
  });
});

describe("todayItems", () => {
  const today = "2026-12-05";

  it("keeps only items due today", () => {
    const items = [
      item(1, "water", "2026-12-04"),
      item(2, "water", today),
      item(3, "water", "2026-12-06"),
    ];

    expect(todayItems(items, today)).toEqual([item(2, "water", today)]);
  });

  it("sorts items by plant id", () => {
    const items = [
      item(3, "water", today),
      item(1, "water", today),
      item(1, "fertilize", today),
      item(2, "water", today),
    ];

    expect(todayItems(items, today)).toEqual([
      item(1, "water", today),
      item(1, "fertilize", today),
      item(2, "water", today),
      item(3, "water", today),
    ]);
  });

  it("returns nothing when no item is due today", () => {
    expect(todayItems([item(1, "water", "2026-12-04")], today)).toEqual([]);
  });
});

describe("overdueItems", () => {
  const today = "2026-12-05";

  it("keeps only items due before today and counts overdue days", () => {
    const items = [
      item(1, "water", "2026-12-04"),
      item(2, "water", today),
      item(3, "water", "2026-12-06"),
    ];

    expect(overdueItems(items, today)).toEqual([
      { ...item(1, "water", "2026-12-04"), daysOverdue: 1 },
    ]);
  });

  it("counts overdue days across months and years", () => {
    const items = [
      item(1, "water", "2026-11-28"),
      item(2, "water", "2025-12-05"),
    ];

    expect(
      overdueItems(items, today).map((overdue) => overdue.daysOverdue),
    ).toEqual([365, 7]);
  });

  it("sorts by due date first, then by plant id", () => {
    const items = [
      item(1, "water", "2026-12-03"),
      item(3, "water", "2026-12-01"),
      item(2, "fertilize", "2026-12-01"),
      item(2, "water", "2026-12-03"),
    ];

    expect(
      overdueItems(items, today).map(({ plantId, type }) => [plantId, type]),
    ).toEqual([
      [2, "fertilize"],
      [3, "water"],
      [1, "water"],
      [2, "water"],
    ]);
  });

  it("returns nothing when no item is overdue", () => {
    expect(overdueItems([item(1, "water", today)], today)).toEqual([]);
  });
});
