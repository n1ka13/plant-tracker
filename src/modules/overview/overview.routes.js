export function overviewRoutes(app, { overviewService }) {
  app.get("/overview/today", async () => {
    return overviewService.today();
  });

  app.get("/overview/stats", async () => {
    return overviewService.stats();
  });
}
