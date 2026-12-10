import config from "./vitest.config.js";

export default {
  ...config,
  test: {
    ...config.test,
    projects: config.test.projects.filter(
      (project) => project.test.name !== "e2e",
    ),
  },
};
