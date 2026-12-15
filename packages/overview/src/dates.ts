import type { IsoDate } from "./types.ts";

const dayInMs = 24 * 60 * 60 * 1000;

function parseDate(date: IsoDate): number {
  return Date.parse(`${date}T00:00:00Z`);
}

export function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(parseDate(date) + days * dayInMs).toISOString().slice(0, 10);
}

export function daysBetween(from: IsoDate, to: IsoDate): number {
  return Math.round((parseDate(to) - parseDate(from)) / dayInMs);
}
