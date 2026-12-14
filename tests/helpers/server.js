import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as sleep } from "node:timers/promises";

const readyTimeoutMs = 15000;

export function startServer({ port, databaseUrl, env = {} }) {
  const child = spawn(process.execPath, ["dist/server.js"], {
    env: {
      ...process.env,
      DATABASE_URL: databaseUrl,
      PORT: String(port),
      APP_VERSION: "e2e",
      ...env,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  const exited = once(child, "exit").then(([code]) => code);
  let output = "";

  child.stdout.on("data", (chunk) => (output += chunk));
  child.stderr.on("data", (chunk) => (output += chunk));

  return {
    url: `http://127.0.0.1:${port}`,
    exited,
    output: () => output,
    logs: () =>
      output
        .split("\n")
        .filter((line) => line.startsWith("{"))
        .map((line) => JSON.parse(line)),
    async stop() {
      child.kill("SIGTERM");
      return exited;
    },
    hasExited: () => child.exitCode !== null,
  };
}

export async function waitUntilReady(server) {
  const deadline = Date.now() + readyTimeoutMs;

  while (Date.now() < deadline) {
    if (server.hasExited()) {
      throw new Error(`Server exited before it was ready:\n${server.output()}`);
    }

    const ready = await fetch(`${server.url}/health`).then(
      (response) => response.ok,
      () => false,
    );

    if (ready) {
      return;
    }

    await sleep(200);
  }

  await server.stop();
  throw new Error(`Server was not ready in time:\n${server.output()}`);
}

export async function waitForLog(server, message, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    if (server.output().includes(`"msg":"${message}"`)) {
      return;
    }

    if (server.hasExited()) {
      break;
    }

    await sleep(200);
  }

  throw new Error(`No "${message}" in logs:\n${server.output()}`);
}
