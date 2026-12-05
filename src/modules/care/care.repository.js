export function createCareRepository() {
  const events = [];
  let nextId = 1;

  function byNewestDate(a, b) {
    return b.date.localeCompare(a.date) || b.id - a.id;
  }

  return {
    async create(data) {
      const event = { id: nextId++, ...data, createdAt: new Date() };
      events.push(event);
      return { ...event };
    },

    async findOne({ plantId, type, date }) {
      const event = events.find(
        (item) =>
          item.plantId === plantId && item.type === type && item.date === date,
      );
      return event ? { ...event } : null;
    },

    async findById(id) {
      const event = events.find((item) => item.id === id);
      return event ? { ...event } : null;
    },

    async findByPlants(plantIds) {
      return events
        .filter((event) => plantIds.includes(event.plantId))
        .sort(byNewestDate)
        .map((event) => ({ ...event }));
    },

    async delete(id) {
      const index = events.findIndex((item) => item.id === id);
      events.splice(index, 1);
    },
  };
}
