import { getUser } from "../../shared/context.js";

export function createOverviewService({ overview }) {
  return {
    today() {
      return overview.today(getUser().id);
    },

    stats() {
      return overview.stats(getUser().id);
    },
  };
}
