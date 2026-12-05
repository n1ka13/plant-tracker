export function systemRoutes(app, { version }) {
  app.get("/health", async () => ({ status: "ok" }));
  app.get("/version", async () => ({ version }));
}
