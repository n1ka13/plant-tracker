import { startServer, waitUntilReady } from "../helpers/server.js";

export default async function setup(project) {
  const server = startServer({
    port: 3100,
    databaseUrl: project.config.env.DATABASE_URL,
  });

  await waitUntilReady(server);
  project.provide("baseUrl", server.url);

  return async () => {
    await server.stop();
  };
}
