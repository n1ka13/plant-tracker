export function overviewRoutes(app, { overviewService }) {
  app.get("/overview/today", async (request) => {
    return overviewService.today(request.user.id);
  });

  app.get("/overview/stats", async (request) => {
    return overviewService.stats(request.user.id);
  });
}
