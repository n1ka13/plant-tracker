module.exports = {
  forbidden: [
    {
      name: "no-circular",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "module-imports-only-itself-and-shared",
      severity: "error",
      from: { path: "^src/modules/([^/]+)/" },
      to: { path: "^src/", pathNot: "^src/(modules/$1/|shared/)" },
    },
    {
      name: "shared-is-independent",
      severity: "error",
      from: { path: "^src/shared/" },
      to: { path: "^src/", pathNot: "^src/shared/" },
    },
    {
      name: "only-app-imports-modules",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/(app\\.js|modules/)" },
      to: { path: "^src/modules/" },
    },
    {
      name: "http-not-to-repository",
      severity: "error",
      from: { path: "\\.(routes|hook)\\.js$" },
      to: { path: "\\.repository\\.js$" },
    },
    {
      name: "service-not-to-http",
      severity: "error",
      from: { path: "\\.service\\.js$" },
      to: { path: "\\.(routes|hook)\\.js$|node_modules/fastify" },
    },
    {
      name: "repository-only-storage",
      severity: "error",
      from: { path: "\\.repository\\.js$" },
      to: { path: "\\.(routes|hook|service)\\.js$|node_modules/fastify" },
    },
    {
      name: "only-db-imports-prisma-and-pg",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/(db|generated)/" },
      to: { path: "^src/generated/|node_modules/(@prisma|pg)/" },
    },
    {
      name: "only-server-imports-db",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/(server\\.js|db/)" },
      to: { path: "^src/db/" },
    },
    {
      name: "library-is-independent",
      severity: "error",
      from: { path: "^packages/overview/src/" },
      to: { pathNot: "^packages/overview/src/" },
    },
    {
      name: "only-app-imports-library",
      severity: "error",
      from: { path: "^src/", pathNot: "^src/app\\.js$" },
      to: { path: "^packages/" },
    },
    {
      name: "library-only-through-entry",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^packages/", pathNot: "^packages/overview/src/index\\.ts$" },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules|^src/generated/" },
    moduleSystems: ["es6"],
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "default"],
    },
  },
};
