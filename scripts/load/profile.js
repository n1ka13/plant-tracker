import { createReadStream, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createInterface } from "node:readline";

const topCount = 15;
const minorShare = 0.005;
const hiddenRoutes = new Set(["GET /health", "GET /version"]);
const specialFrames = new Set(["(idle)", "(program)", "(garbage collector)"]);

function category({ functionName, url }) {
  if (specialFrames.has(functionName)) {
    return functionName;
  }

  const module = url.match(/\/src\/modules\/([^/]+)\//);

  if (module) {
    return `src/modules/${module[1]}`;
  }

  if (url.includes("/src/generated/")) {
    return "src/generated (Prisma Client)";
  }

  if (url.includes("/src/")) {
    return "src (інше)";
  }

  const library = url.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);

  if (library) {
    return library[1];
  }

  return "Node.js (вбудоване)";
}

function frameName({ functionName, url, lineNumber }) {
  const file = url.replace(/^.*?\/(src|node_modules)\//, "$1/");
  return `${functionName || "(анонімна)"} ${file}:${lineNumber + 1}`;
}

function share(part, total) {
  return `${Math.round((part / total) * 1000) / 10}%`;
}

function readCpuProfile(directory) {
  const file = readdirSync(directory).find((name) =>
    name.endsWith(".cpuprofile"),
  );
  return JSON.parse(readFileSync(join(directory, file), "utf8"));
}

function summarizeCpu(profile) {
  const nodes = new Map(profile.nodes.map((node) => [node.id, node]));
  const categories = new Map();
  const frames = new Map();
  let total = 0;

  profile.samples.forEach((nodeId, index) => {
    const { callFrame } = nodes.get(nodeId);
    const time = profile.timeDeltas[index];
    const group = category(callFrame);
    total += time;
    categories.set(group, (categories.get(group) ?? 0) + time);

    if (!specialFrames.has(callFrame.functionName)) {
      const name = frameName(callFrame);
      frames.set(name, (frames.get(name) ?? 0) + time);
    }
  });

  const busy = total - (categories.get("(idle)") ?? 0);
  const major = [...categories]
    .filter(([, time]) => time >= total * minorShare)
    .sort((a, b) => b[1] - a[1]);
  const minor = total - major.reduce((sum, [, time]) => sum + time, 0);

  return {
    busy,
    total,
    categories: [...major, ["інше, кожне менше 0.5%", minor]],
    frames: [...frames].sort((a, b) => b[1] - a[1]).slice(0, topCount),
  };
}

function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function routeOf(method, url) {
  return `${method} ${url.split("?")[0].replace(/\/\d+/g, "/:id")}`;
}

async function splitDatabaseTime(logFile) {
  const open = new Map();
  const routes = new Map();
  const lines = createInterface({ input: createReadStream(logFile) });

  for await (const line of lines) {
    if (!line.startsWith("{")) {
      continue;
    }

    const entry = JSON.parse(line);

    if (entry.msg === "incoming request") {
      open.set(entry.bpId, {
        route: routeOf(entry.req.method, entry.req.url),
        database: 0,
      });
    } else if (entry.msg === "db query" && open.has(entry.bpId)) {
      open.get(entry.bpId).database += entry.durationMs;
    } else if (entry.msg === "request completed" && open.has(entry.bpId)) {
      const { route, database } = open.get(entry.bpId);
      open.delete(entry.bpId);

      if (!routes.has(route)) {
        routes.set(route, { response: [], database: [] });
      }

      routes.get(route).response.push(entry.responseTime);
      routes.get(route).database.push(database);
    }
  }

  return [...routes]
    .filter(([route]) => !hiddenRoutes.has(route))
    .map(([route, { response, database }]) => ({
      route,
      requests: response.length,
      response: mean(response),
      database: mean(database),
    }));
}

function round(value) {
  return Math.round(value * 10) / 10;
}

export async function profileReport({ directory, probeFile, logFile, title }) {
  const probe = JSON.parse(readFileSync(probeFile, "utf8"));
  const cpu = summarizeCpu(readCpuProfile(directory));
  const routes = await splitDatabaseTime(logFile);
  const lines = [
    `# Профіль: ${title}`,
    "",
    "## Процес",
    "",
    `- Тривалість навантаження: ${probe.seconds} с, запитів: ${probe.requests}.`,
    `- CPU: ${probe.cpuSeconds} с, тобто ${probe.cpuPercent}% одного ядра; ${probe.cpuMsPerRequest} мс CPU на запит.`,
    `- Затримка event loop: p50 ${probe.eventLoopDelayMs.p50} мс, p99 ${probe.eventLoopDelayMs.p99} мс, максимум ${probe.eventLoopDelayMs.max} мс.`,
    `- Пам'ять: rss на старті навантаження ${probe.rssStartMb} МБ, пік ${probe.rssPeakMb} МБ; пік heapUsed ${probe.heapUsedPeakMb} МБ.`,
    "",
    "## Де витрачено CPU (за CPU-профілем)",
    "",
    `Зайнятий час: ${share(cpu.busy, cpu.total)} від усього часу профілю.`,
    "",
    "| Частина | Частка часу |",
    "| --- | --- |",
    ...cpu.categories.map(
      ([name, time]) => `| ${name} | ${share(time, cpu.total)} |`,
    ),
    "",
    `## Топ ${topCount} функцій за власним часом`,
    "",
    "| Функція | Частка зайнятого часу |",
    "| --- | --- |",
    ...cpu.frames.map(
      ([name, time]) => `| \`${name}\` | ${share(time, cpu.busy)} |`,
    ),
    "",
    "## Час запиту: БД і решта (за логами, середні; тривалість запиту до БД у логах округлена до 1 мс)",
    "",
    "| Маршрут | Запитів | Відповідь, мс | Запити до БД, мс | Решта, мс |",
    "| --- | --- | --- | --- | --- |",
    ...routes.map(
      (row) =>
        `| ${row.route} | ${row.requests} | ${round(row.response)} | ${round(row.database)} | ${round(row.response - row.database)} |`,
    ),
  ];

  return `${lines.join("\n")}\n`;
}
