import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { cpus, totalmem } from "node:os";
import { todayInKyiv } from "../../src/shared/dates.js";
import { loadDatabaseUrl, openLoadDatabase } from "./database.js";
import { runLoad } from "./measure.js";
import { profileReport } from "./profile.js";
import { scenarios } from "./scenarios.js";
import { startServer } from "./server.js";

const port = 3100;
const warmupMs = 3000;
const durationMs = 10000;
const repetitions = 5;
const workerSeed = 1000;
const metrics = ["p50", "p95", "p99", "rps"];
const resultsDirectory = "docs/audits/lab5/load";
const serverLogFile = "reports/load/server.log";
const profileDirectory = "reports/profile";
const profileResultsDirectory = "docs/audits/lab5/profile";
const probeFile = `${profileDirectory}/probe.json`;
const budgets = JSON.parse(
  readFileSync(new URL("./budgets.json", import.meta.url), "utf8"),
);

const args = process.argv.slice(2);
const profiling = args.includes("--profile");

function selectedScenarios() {
  const ids = args.filter((arg) => arg !== "--profile");

  if (ids.length === 0) {
    return scenarios;
  }

  const unknown = ids.filter((id) => !scenarios.some((s) => s.id === id));

  if (unknown.length > 0) {
    throw new Error(`Unknown scenarios: ${unknown.join(", ")}`);
  }

  return scenarios.filter((scenario) => ids.includes(scenario.id));
}

function isDirty() {
  return (
    execSync("git status --porcelain --untracked-files=no").toString() !== ""
  );
}

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function aggregate(repeats) {
  const names = [...new Set(repeats.flat().map((row) => row.endpoint))];

  return names.map((endpoint) => {
    const samples = repeats.flatMap((repeat) =>
      repeat.filter((row) => row.endpoint === endpoint),
    );
    const row = { endpoint, repeats: samples.length };

    for (const metric of metrics) {
      const values = samples.map((sample) => sample[metric]);
      row[metric] = median(values);
      row[`${metric}Min`] = Math.min(...values);
      row[`${metric}Max`] = Math.max(...values);
    }

    row.errors = samples.reduce((sum, sample) => sum + sample.errors, 0);
    row.requests = samples.reduce((sum, sample) => sum + sample.requests, 0);
    return row;
  });
}

function budgetKey(row) {
  return `${row.scenario} | ${row.users} | ${row.endpoint}`;
}

function toMarkdown(result) {
  const lines = [
    `# Навантаження: ${result.version}`,
    "",
    `${result.date}, ${result.machine}, Node ${result.node}. Розігрів ${warmupMs / 1000} с, замір ${durationMs / 1000} с, повторів ${repetitions}. Значення — медіана повторів, у дужках мінімум–максимум.`,
    "",
    "| Сценарій | Користувачі | Потоки | Ендпоінт | p50, мс | p95, мс | p99, мс | Запитів/с | Помилки | Повтори |",
    "| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |",
  ];

  for (const row of result.rows) {
    lines.push(
      `| ${row.scenario} | ${row.users} | ${row.concurrency} | ${row.endpoint} | ${row.p50} | ${row.p95} (${row.p95Min}–${row.p95Max}) | ${row.p99} | ${row.rps} (${row.rpsMin}–${row.rpsMax}) | ${row.errors} | ${row.repeats} |`,
    );
  }

  return `${lines.join("\n")}\n`;
}

function print(text) {
  process.stdout.write(`${text}\n`);
}

const databaseUrl = loadDatabaseUrl();
const db = await openLoadDatabase(databaseUrl);
const users = await db.users();
const profileOptions = {
  entry: "src/server.js",
  nodeArgs: [
    "--cpu-prof",
    `--cpu-prof-dir=${profileDirectory}`,
    `--import=${new URL("./probe.js", import.meta.url).href}`,
  ],
  env: { PROBE_FILE: probeFile },
};

if (profiling) {
  rmSync(profileDirectory, { recursive: true, force: true });
  mkdirSync(profileDirectory, { recursive: true });
}

const server = await startServer({
  databaseUrl,
  port,
  logFile: serverLogFile,
  ...(profiling ? profileOptions : {}),
});
const rows = [];
let version;

try {
  version = (await (await fetch(`${server.url}/version`)).json()).version;
  print(`version ${version}`);

  for (const scenario of selectedScenarios()) {
    for (const run of scenario.runs) {
      const runUsers = users.filter(run.users);
      const repeats = [];

      for (let repeat = 0; repeat < repetitions; repeat++) {
        await db.removeCareFrom(todayInKyiv());
        repeats.push(
          await runLoad({
            url: server.url,
            users: runUsers,
            run,
            warmupMs,
            durationMs,
            seed: workerSeed,
          }),
        );
      }

      for (const row of aggregate(repeats)) {
        const result = {
          scenario: scenario.title,
          users: run.label,
          concurrency: run.concurrency,
          ...row,
        };
        rows.push(result);
        print(
          `${result.scenario} | ${result.users} | ${result.concurrency} | ${result.endpoint} | p50 ${result.p50} | p95 ${result.p95} (${result.p95Min}–${result.p95Max}) | p99 ${result.p99} | ${result.rps}/с | помилки ${result.errors} | повторів ${result.repeats}`,
        );
      }
    }
  }
} finally {
  await db.removeCareFrom(todayInKyiv());
  await db.close();
  await server.stop();
}

async function saveProfile(name) {
  const scenarioList = selectedScenarios();
  const report = await profileReport({
    directory: profileDirectory,
    probeFile,
    logFile: serverLogFile,
    title: `${name}, ${scenarioList.map((scenario) => scenario.title).join(", ")}`,
  });
  const file = `${profileResultsDirectory}/${name}-${scenarioList.map((scenario) => scenario.id).join("-")}.md`;

  mkdirSync(profileResultsDirectory, { recursive: true });
  writeFileSync(file, report);
  print(report);
  print(`saved ${file}`);
  return 0;
}

function saveLoadResults(name) {
  const result = {
    version: name,
    date: new Date().toISOString(),
    machine: `${cpus()[0].model}, ${cpus().length} CPU, ${Math.round(totalmem() / 2 ** 30)} ГБ`,
    node: process.version,
    settings: { warmupMs, durationMs, repetitions, port },
    rows,
  };

  mkdirSync(resultsDirectory, { recursive: true });
  writeFileSync(
    `${resultsDirectory}/${name}.json`,
    `${JSON.stringify(result, null, 2)}\n`,
  );
  writeFileSync(`${resultsDirectory}/${name}.md`, toMarkdown(result));
  print(`saved ${resultsDirectory}/${name}.md`);

  const overBudget = rows.filter(
    (row) =>
      budgets[budgetKey(row)] !== undefined &&
      row.p95 > budgets[budgetKey(row)],
  );

  for (const row of overBudget) {
    print(
      `over budget: ${budgetKey(row)} p95 ${row.p95} > ${budgets[budgetKey(row)]}`,
    );
  }

  return overBudget.length > 0 ? 1 : 0;
}

const name = isDirty() ? `${version}-dirty` : version;
process.exitCode = profiling ? await saveProfile(name) : saveLoadResults(name);
