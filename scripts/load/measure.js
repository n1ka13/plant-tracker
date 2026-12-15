import { createHistogram } from "node:perf_hooks";
import { endpoints } from "./scenarios.js";
import { createRandom, pick } from "./random.js";

const totalName = "усі запити";

function pickWeighted(random, mix) {
  const total = mix.reduce((sum, entry) => sum + entry.weight, 0);
  let point = random() * total;

  for (const entry of mix) {
    point -= entry.weight;

    if (point < 0) {
      return entry.endpoint;
    }
  }

  return mix.at(-1).endpoint;
}

async function send(url, userId, { method, path, body }) {
  const headers = { "x-user-id": String(userId) };

  if (body) {
    headers["content-type"] = "application/json";
  }

  try {
    const response = await fetch(`${url}${path}`, {
      method,
      headers,
      body: body && JSON.stringify(body),
    });
    await response.arrayBuffer();
    return response.ok;
  } catch {
    return false;
  }
}

function toMs(nanoseconds) {
  return Math.round(nanoseconds / 1e5) / 10;
}

function summarize(stats, durationMs) {
  const totalLast = ([a], [b]) => (a === totalName) - (b === totalName);

  return [...stats].sort(totalLast).map(([name, { histogram, errors }]) => ({
    endpoint: name,
    requests: histogram.count,
    rps: Math.round((histogram.count / durationMs) * 10000) / 10,
    p50: toMs(histogram.percentile(50)),
    p95: toMs(histogram.percentile(95)),
    p99: toMs(histogram.percentile(99)),
    max: toMs(histogram.max),
    errors,
  }));
}

export async function runLoad({ url, users, run, warmupMs, durationMs, seed }) {
  const stats = new Map();
  const measureFrom = performance.now() + warmupMs;
  const endAt = measureFrom + durationMs;

  function record(name, nanoseconds, ok) {
    if (!stats.has(name)) {
      stats.set(name, { histogram: createHistogram(), errors: 0 });
    }

    const entry = stats.get(name);
    entry.histogram.record(Math.max(1, nanoseconds));

    if (!ok) {
      entry.errors += 1;
    }
  }

  async function worker(index) {
    const random = createRandom(seed + index);

    while (performance.now() < endAt) {
      const endpoint = endpoints[pickWeighted(random, run.mix)];
      const user = pick(random, users);
      const request = endpoint.request(pick(random, user.plantIds));
      const sentAt = performance.now();
      const ok = await send(url, user.id, request);
      const nanoseconds = Math.round((performance.now() - sentAt) * 1e6);

      if (sentAt >= measureFrom) {
        record(endpoint.name, nanoseconds, ok);

        if (run.mix.length > 1) {
          record(totalName, nanoseconds, ok);
        }
      }
    }
  }

  await Promise.all(
    Array.from({ length: run.concurrency }, (_, index) => worker(index)),
  );

  return summarize(stats, durationMs);
}
