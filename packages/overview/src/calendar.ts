import type { Calendar } from "./types.ts";

export function createZonedCalendar(timeZone: string): Calendar {
  const format = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return {
    today: () => format.format(new Date()),
    dateOf: (moment) => format.format(moment),
  };
}
