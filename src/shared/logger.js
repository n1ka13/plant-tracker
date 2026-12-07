import { randomUUID } from "node:crypto";
import pino from "pino";

export function createLoggers(level = "info") {
  const root = pino({ level });
  const startupId = `startup-${randomUUID()}`;

  return {
    root,
    startup: { bpId: startupId, logger: root.child({ bpId: startupId }) },
  };
}
