export const endpoints = {
  plants: {
    name: "GET /plants",
    request: () => ({ method: "GET", path: "/plants" }),
  },
  careList: {
    name: "GET /plants/:plantId/care",
    request: (plantId) => ({ method: "GET", path: `/plants/${plantId}/care` }),
  },
  today: {
    name: "GET /overview/today",
    request: () => ({ method: "GET", path: "/overview/today" }),
  },
  stats: {
    name: "GET /overview/stats",
    request: () => ({ method: "GET", path: "/overview/stats" }),
  },
  careAdd: {
    name: "POST /plants/:plantId/care",
    request: (plantId) => ({
      method: "POST",
      path: `/plants/${plantId}/care`,
      body: { type: "water" },
    }),
  },
};

const regularUsers = { from: 1001, to: 1200 };
const probeUsers = [
  { id: 2010, label: "10 рослин" },
  { id: 2100, label: "100 рослин" },
  { id: 2500, label: "500 рослин" },
];
const readEndpoints = ["plants", "careList", "today", "stats"];

function isRegular(user) {
  return user.id >= regularUsers.from && user.id <= regularUsers.to;
}

export const scenarios = [
  {
    id: "n1",
    title: "Н1. Базова лінія",
    runs: [...readEndpoints, "careAdd"].map((endpoint) => ({
      label: "звичайні",
      users: isRegular,
      concurrency: 1,
      mix: [{ endpoint, weight: 1 }],
    })),
  },
  {
    id: "n2",
    title: "Н2. Типовий день",
    runs: [
      {
        label: "звичайні",
        users: isRegular,
        concurrency: 10,
        mix: [
          { endpoint: "today", weight: 40 },
          { endpoint: "plants", weight: 20 },
          { endpoint: "careList", weight: 15 },
          { endpoint: "careAdd", weight: 15 },
          { endpoint: "stats", weight: 10 },
        ],
      },
    ],
  },
  {
    id: "n3",
    title: "Н3. Обсяг даних",
    runs: probeUsers.flatMap((probe) =>
      readEndpoints.map((endpoint) => ({
        label: probe.label,
        users: (user) => user.id === probe.id,
        concurrency: 1,
        mix: [{ endpoint, weight: 1 }],
      })),
    ),
  },
];
