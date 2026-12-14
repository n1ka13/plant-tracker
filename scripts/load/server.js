import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, openSync } from "node:fs";
import { dirname } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const readyTimeoutMs = 30000;

async function isHealthy(url) {
  return fetch(`${url}/health`).then(
    (response) => response.ok,
    () => false,
  );
}

export async function startServer({
  databaseUrl,
  port,
  logFile,
  entry = "dist/server.js",
  nodeArgs = [],
  env = {},
}) {
  const url = `http://127.0.0.1:${port}`;

  if (await isHealthy(url)) {
    throw new Error(`Port ${port} is already in use`);
  }

  mkdirSync(dirname(logFile), { recursive: true });
  const log = openSync(logFile, "w");
  const child = spawn(process.execPath, [...nodeArgs, entry], {
    env: {
      ...process.env,
      ...env,
      DATABASE_URL: databaseUrl,
      PORT: String(port),
    },
    stdio: ["ignore", log, log],
  });
  const exited = once(child, "exit").then(([code]) => code);
  const deadline = Date.now() + readyTimeoutMs;

  while (!(await isHealthy(url))) {
    if (child.exitCode !== null || Date.now() > deadline) {
      child.kill("SIGTERM");
      throw new Error(`Server did not start, see ${logFile}`);
    }

    await sleep(200);
  }

  return {
    url,
    async stop() {
      child.kill("SIGTERM");
      return exited;
    },
  };
}
