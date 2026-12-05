const plantFields = {
  name: { type: "string", minLength: 1, maxLength: 100 },
  species: { type: ["string", "null"], maxLength: 100 },
  location: { type: ["string", "null"], maxLength: 100 },
  wateringIntervalDays: { type: "integer", minimum: 1, maximum: 365 },
  fertilizingIntervalDays: {
    type: ["integer", "null"],
    minimum: 1,
    maximum: 365,
  },
};

const params = {
  type: "object",
  required: ["plantId"],
  properties: { plantId: { type: "integer", minimum: 1 } },
};

const createSchema = {
  body: {
    type: "object",
    additionalProperties: false,
    required: ["name", "wateringIntervalDays"],
    properties: plantFields,
  },
};

const updateSchema = {
  params,
  body: {
    type: "object",
    additionalProperties: false,
    minProperties: 1,
    properties: plantFields,
  },
};

export function plantsRoutes(app, { plantsService }) {
  app.post("/plants", { schema: createSchema }, async (request, reply) => {
    const plant = await plantsService.create(request.user.id, request.body);
    return reply.code(201).send(plant);
  });

  app.get("/plants", async (request) => {
    return plantsService.list(request.user.id);
  });

  app.get("/plants/:plantId", { schema: { params } }, async (request) => {
    return plantsService.getById(request.user.id, request.params.plantId);
  });

  app.patch("/plants/:plantId", { schema: updateSchema }, async (request) => {
    return plantsService.update(
      request.user.id,
      request.params.plantId,
      request.body,
    );
  });

  app.delete(
    "/plants/:plantId",
    { schema: { params } },
    async (request, reply) => {
      await plantsService.remove(request.user.id, request.params.plantId);
      return reply.code(204).send();
    },
  );
}
