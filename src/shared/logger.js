import { randomUUID } from "node:crypto";
import pino from "pino";

const serializers = {
  req: (request) => ({ method: request.method, url: request.url }),
  res: (reply) => ({ statusCode: reply.statusCode }),
  err: pino.stdSerializers.err,
};

export function createLoggers(level = "info") {
  const root = pino({ level, serializers }, pino.destination({ sync: true }));
  const startupId = `startup-${randomUUID()}`;

  return {
    root,
    startup: { bpId: startupId, logger: root.child({ bpId: startupId }) },
  };
}
