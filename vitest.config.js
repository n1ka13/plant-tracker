import { defineConfig } from "vitest/config";

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://plant:plant@localhost:55433/plant_tracker_test";

const databaseProject = {
  env: { DATABASE_URL: testDatabaseUrl },
  fileParallelism: false,
};

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.js"],
        },
      },
      {
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.js"],
          ...databaseProject,
        },
      },
      {
        test: {
          name: "e2e",
          include: ["tests/e2e/**/*.test.js"],
          globalSetup: ["tests/e2e/global-setup.js"],
          ...databaseProject,
        },
      },
    ],
  },
});
