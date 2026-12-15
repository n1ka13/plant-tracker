import { defineConfig } from "vitest/config";

process.env.TZ = "UTC";

const testDatabaseUrl =
  process.env.TEST_DATABASE_URL ??
  "postgresql://plant:plant@localhost:55433/plant_tracker_test";

const databaseProject = {
  env: { DATABASE_URL: testDatabaseUrl },
  fileParallelism: false,
};

export default defineConfig({
  test: {
    coverage: {
      provider: "v8",
      include: ["src/**/*.js", "packages/*/src/**/*.ts"],
      exclude: ["src/generated/**"],
      reporter: [["text", { skipFull: false }], "html"],
      thresholds: {
        "packages/overview/src/schedule.ts": { branches: 100 },
      },
    },
    projects: [
      {
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.js", "packages/*/tests/**/*.test.ts"],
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
