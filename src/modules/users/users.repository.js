const seedUsers = [
  { id: 1, name: "Nika" },
  { id: 2, name: "Test" },
];

export function createUsersRepository() {
  const users = seedUsers.map((user) => ({ ...user }));

  return {
    async findById(id) {
      const user = users.find((item) => item.id === id);
      return user ? { ...user } : null;
    },
  };
}
