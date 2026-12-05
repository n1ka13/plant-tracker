export function createPlantsRepository() {
  const plants = [];
  let nextId = 1;

  return {
    async create(data) {
      const plant = { id: nextId++, ...data, createdAt: new Date() };
      plants.push(plant);
      return { ...plant };
    },

    async findByUser(userId) {
      return plants
        .filter((plant) => plant.userId === userId)
        .map((plant) => ({ ...plant }));
    },

    async findById(id) {
      const plant = plants.find((item) => item.id === id);
      return plant ? { ...plant } : null;
    },

    async update(id, data) {
      const plant = plants.find((item) => item.id === id);
      Object.assign(plant, data);
      return { ...plant };
    },

    async delete(id) {
      const index = plants.findIndex((item) => item.id === id);
      plants.splice(index, 1);
    },
  };
}
