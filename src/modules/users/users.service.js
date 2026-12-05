export function createUsersService({ usersRepository }) {
  return {
    async getById(id) {
      return usersRepository.findById(id);
    },
  };
}
