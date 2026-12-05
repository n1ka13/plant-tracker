import Fastify from "fastify";
import { NotFoundError, ValidationError } from "./shared/errors.js";
import { systemRoutes } from "./modules/system/system.routes.js";
import { createUsersRepository } from "./modules/users/users.repository.js";
import { createUsersService } from "./modules/users/users.service.js";
import { createAuthHook } from "./modules/users/users.hook.js";
import { createPlantsRepository } from "./modules/plants/plants.repository.js";
import { createPlantsService } from "./modules/plants/plants.service.js";
import { plantsRoutes } from "./modules/plants/plants.routes.js";
import { createCareRepository } from "./modules/care/care.repository.js";
import { createCareService } from "./modules/care/care.service.js";
import { careRoutes } from "./modules/care/care.routes.js";
import { createOverviewService } from "./modules/overview/overview.service.js";
import { overviewRoutes } from "./modules/overview/overview.routes.js";

function handleError(error, request, reply) {
  if (error instanceof NotFoundError) {
    return reply
      .code(404)
      .send({ statusCode: 404, error: "Not Found", message: error.message });
  }

  if (error instanceof ValidationError) {
    return reply
      .code(400)
      .send({ statusCode: 400, error: "Bad Request", message: error.message });
  }

  return reply.send(error);
}

export function buildApp({ version, logger = false }) {
  const usersService = createUsersService({
    usersRepository: createUsersRepository(),
  });
  const plantsService = createPlantsService({
    plantsRepository: createPlantsRepository(),
  });
  const careService = createCareService({
    careRepository: createCareRepository(),
    plantsService,
  });
  const overviewService = createOverviewService({ plantsService, careService });

  const app = Fastify({ logger });
  app.setErrorHandler(handleError);

  systemRoutes(app, { version });

  app.register(async (api) => {
    api.decorateRequest("user", null);
    api.addHook("onRequest", createAuthHook({ usersService }));
    plantsRoutes(api, { plantsService });
    careRoutes(api, { careService });
    overviewRoutes(api, { overviewService });
  });

  return app;
}
