const plantParams = {
  type: "object",
  required: ["plantId"],
  properties: { plantId: { type: "integer", minimum: 1 } },
};

const eventParams = {
  type: "object",
  required: ["plantId", "eventId"],
  properties: {
    plantId: { type: "integer", minimum: 1 },
    eventId: { type: "integer", minimum: 1 },
  },
};

const addSchema = {
  params: plantParams,
  body: {
    type: "object",
    additionalProperties: false,
    required: ["type"],
    properties: {
      type: { type: "string", enum: ["water", "fertilize"] },
      date: {
        type: "string",
        format: "date",
        pattern: "^\\d{4}-\\d{2}-\\d{2}$",
      },
    },
  },
};

export function careRoutes(app, { careService }) {
  app.post(
    "/plants/:plantId/care",
    { schema: addSchema },
    async (request, reply) => {
      const { event, created } = await careService.add(
        request.user.id,
        request.params.plantId,
        request.body,
      );
      return reply.code(created ? 201 : 200).send(event);
    },
  );

  app.get(
    "/plants/:plantId/care",
    { schema: { params: plantParams } },
    async (request) => {
      return careService.listForPlant(request.user.id, request.params.plantId);
    },
  );

  app.delete(
    "/plants/:plantId/care/:eventId",
    { schema: { params: eventParams } },
    async (request, reply) => {
      await careService.remove(
        request.user.id,
        request.params.plantId,
        request.params.eventId,
      );
      return reply.code(204).send();
    },
  );
}
