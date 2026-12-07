import { setContextUser } from "../../shared/context.js";

function unauthorized(reply, message) {
  return reply
    .code(401)
    .send({ statusCode: 401, error: "Unauthorized", message });
}

export function createAuthHook({ usersService }) {
  return async function authHook(request, reply) {
    const header = request.headers["x-user-id"];

    if (!header || !/^[1-9]\d*$/.test(header)) {
      return unauthorized(reply, "Missing or invalid X-User-Id header");
    }

    const user = await usersService.getById(Number(header));

    if (!user) {
      return unauthorized(reply, "Unknown user");
    }

    request.user = user;
    setContextUser(user);
  };
}
