import pg from "pg";
import { addDays, todayInKyiv } from "../../src/shared/dates.js";

const loadDatabaseName = "plant_tracker_load";
const randomSeed = 20261215;
const batchSize = 20000;

const regularUsers = { firstId: 1001, count: 200 };
const probeUsers = [
  { id: 2010, plants: 10 },
  { id: 2100, plants: 100 },
  { id: 2500, plants: 500 },
];

const species = [
  "Monstera deliciosa",
  "Ficus elastica",
  "Epipremnum aureum",
  "Calathea orbifolia",
  "Sansevieria trifasciata",
  "Spathiphyllum wallisii",
  "Zamioculcas zamiifolia",
  "Chlorophytum comosum",
];
const locations = ["вітальня", "спальня", "кухня", "балкон", "кабінет", null];

function createRandom(seed) {
  let state = seed;

  return function random() {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const random = createRandom(randomSeed);

function randomInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function pick(items) {
  return items[randomInt(0, items.length - 1)];
}

function regularPlantCount() {
  const share = random();

  if (share < 0.7) {
    return randomInt(3, 15);
  }

  if (share < 0.95) {
    return randomInt(20, 60);
  }

  return randomInt(150, 400);
}

function checkDatabaseUrl(databaseUrl) {
  const url = new URL(databaseUrl);

  if (url.pathname !== `/${loadDatabaseName}`) {
    throw new Error(
      `Load seed must use ${loadDatabaseName}, got ${url.pathname}`,
    );
  }
}

function careDates(createdDay, interval, yesterday) {
  const dates = [];
  let day = createdDay;

  while (true) {
    day = addDays(day, interval + randomInt(-1, 1));

    if (day > yesterday) {
      return dates;
    }

    if (random() >= 0.1) {
      dates.push(day);
    }
  }
}

function generate(today) {
  const yesterday = addDays(today, -1);
  const users = [];
  const plants = [];
  const events = { plantId: [], type: [], date: [] };

  function addUser(id, plantCount) {
    users.push({ id, name: `Load ${id}` });

    for (let number = 1; number <= plantCount; number++) {
      const plantId = plants.length + 1;
      const createdDay = addDays(today, -randomInt(365, 730));
      const watering = randomInt(3, 14);
      const fertilizing = random() < 0.6 ? randomInt(14, 30) : null;

      plants.push({
        id: plantId,
        userId: id,
        name: `Рослина ${number}`,
        species: pick(species),
        location: pick(locations),
        wateringIntervalDays: watering,
        fertilizingIntervalDays: fertilizing,
        createdAt: `${createdDay}T09:00:00Z`,
      });

      for (const date of careDates(createdDay, watering, yesterday)) {
        events.plantId.push(plantId);
        events.type.push("water");
        events.date.push(date);
      }

      if (fertilizing !== null) {
        for (const date of careDates(createdDay, fertilizing, yesterday)) {
          events.plantId.push(plantId);
          events.type.push("fertilize");
          events.date.push(date);
        }
      }
    }
  }

  for (let index = 0; index < regularUsers.count; index++) {
    addUser(regularUsers.firstId + index, regularPlantCount());
  }

  for (const probe of probeUsers) {
    addUser(probe.id, probe.plants);
  }

  return { users, plants, events };
}

function column(rows, field) {
  return rows.map((row) => row[field]);
}

async function insertData(client, { users, plants, events }) {
  await client.query(
    'INSERT INTO "User" (id, name) SELECT * FROM unnest($1::int[], $2::varchar[])',
    [column(users, "id"), column(users, "name")],
  );

  await client.query(
    `INSERT INTO "Plant" (id, "userId", name, species, location, "wateringIntervalDays", "fertilizingIntervalDays", "createdAt")
     SELECT * FROM unnest($1::int[], $2::int[], $3::varchar[], $4::varchar[], $5::varchar[], $6::int[], $7::int[], $8::timestamptz[])`,
    [
      column(plants, "id"),
      column(plants, "userId"),
      column(plants, "name"),
      column(plants, "species"),
      column(plants, "location"),
      column(plants, "wateringIntervalDays"),
      column(plants, "fertilizingIntervalDays"),
      column(plants, "createdAt"),
    ],
  );

  await client.query(
    `SELECT setval(pg_get_serial_sequence('"Plant"', 'id'), $1)`,
    [plants.length],
  );

  for (let start = 0; start < events.plantId.length; start += batchSize) {
    const end = start + batchSize;
    await client.query(
      `INSERT INTO "CareEvent" ("plantId", type, date)
       SELECT * FROM unnest($1::int[], $2::"CareType"[], $3::date[])`,
      [
        events.plantId.slice(start, end),
        events.type.slice(start, end),
        events.date.slice(start, end),
      ],
    );
  }
}

const databaseUrl = process.env.DATABASE_URL;
checkDatabaseUrl(databaseUrl);

const startedAt = performance.now();
const today = todayInKyiv();
const data = generate(today);
const client = new pg.Client({ connectionString: databaseUrl });

await client.connect();

try {
  await client.query("BEGIN");
  await client.query(
    'TRUNCATE "CareEvent", "Plant", "User" RESTART IDENTITY CASCADE',
  );
  await insertData(client, data);
  await client.query("COMMIT");
  await client.query('ANALYZE "User", "Plant", "CareEvent"');
} catch (error) {
  await client.query("ROLLBACK");
  throw error;
} finally {
  await client.end();
}

const summary = {
  today,
  seed: randomSeed,
  users: data.users.length,
  plants: data.plants.length,
  careEvents: data.events.plantId.length,
  probeUsers: probeUsers.map((probe) => `${probe.id}: ${probe.plants}`),
  seconds: Math.round((performance.now() - startedAt) / 100) / 10,
};

process.stdout.write(`${JSON.stringify(summary, null, 2)}\n`);
