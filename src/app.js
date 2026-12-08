import { randomUUID } from "node:crypto";
import Fastify, { LogController } from "fastify";
import { runWithContext } from "./shared/context.js";
import {
  DatabaseUnavailableError,
  NotFoundError,
  ValidationError,
} from "./shared/errors.js";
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
import { createOverviewRepository } from "./modules/overview/overview.repository.js";
import { createOverviewService } from "./modules/overview/overview.service.js";
import { overviewRoutes } from "./modules/overview/overview.routes.js";

const requestIdPattern = /^[A-Za-z0-9._-]{1,64}$/;

function generateRequestId(request) {
  const header = request.headers["x-request-id"];
  return typeof header === "string" && requestIdPattern.test(header)
    ? header
    : randomUUID();
}

function startRequestContext(request, reply, done) {
  reply.header("x-request-id", request.id);
  runWithContext({ bpId: request.id, logger: request.log, user: null }, done);
}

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

  if (error instanceof DatabaseUnavailableError) {
    return reply.code(503).send({
      statusCode: 503,
      error: "Service Unavailable",
      message: error.message,
    });
  }

  if (error.statusCode && error.statusCode < 500) {
    return reply.send(error);
  }

  request.log.error({ err: error }, "unhandled error");
  return reply.code(500).send({
    statusCode: 500,
    error: "Internal Server Error",
    message: "Internal Server Error",
  });
}

export function buildApp({ version, loggers, db }) {
  const usersService = createUsersService({
    usersRepository: createUsersRepository({ db }),
  });
  const plantsService = createPlantsService({
    plantsRepository: createPlantsRepository({ db }),
  });
  const careService = createCareService({
    careRepository: createCareRepository({ db }),
    plantsService,
  });
  const overviewService = createOverviewService({
    overviewRepository: createOverviewRepository({ db }),
  });

  const app = Fastify({
    loggerInstance: loggers.startup.logger,
    childLoggerFactory: (logger, bindings, options) =>
      loggers.root.child(bindings, options),
    genReqId: generateRequestId,
    requestIdHeader: false,
    logController: new LogController({ requestIdLogLabel: "bpId" }),
  });
  app.addHook("onRequest", startRequestContext);
  app.setErrorHandler(handleError);

  systemRoutes(app, { version });

  app.register(async (api) => {
    api.addHook("onRequest", createAuthHook({ usersService }));
    plantsRoutes(api, { plantsService });
    careRoutes(api, { careService });
    overviewRoutes(api, { overviewService });
  });

  return app;
}
