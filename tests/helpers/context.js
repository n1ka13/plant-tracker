import { runWithContext } from "../../src/shared/context.js";
import { createLoggers } from "../../src/shared/logger.js";

const { root } = createLoggers("silent");

export function inContext(user, callback) {
  return runWithContext({ bpId: "test", logger: root, user }, callback);
}
