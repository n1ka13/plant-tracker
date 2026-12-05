const kyivDateFormat = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Kyiv",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const dayInMs = 24 * 60 * 60 * 1000;

function parseDate(date) {
  return Date.parse(`${date}T00:00:00Z`);
}

export function toKyivDate(timestamp) {
  return kyivDateFormat.format(timestamp);
}

export function todayInKyiv() {
  return toKyivDate(new Date());
}

export function addDays(date, days) {
  return new Date(parseDate(date) + days * dayInMs).toISOString().slice(0, 10);
}

export function daysBetween(from, to) {
  return Math.round((parseDate(to) - parseDate(from)) / dayInMs);
}
