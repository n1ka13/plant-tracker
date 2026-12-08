export function createUsersRepository({ db }) {
  return {
    async findById(id) {
      return db.user.findUnique({ where: { id } });
    },
  };
}
