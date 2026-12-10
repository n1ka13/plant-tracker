import {
  DatabaseUnavailableError,
  NotFoundError,
  ValidationError,
} from "./shared/errors.js";

export function handleError(error, request, reply) {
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
