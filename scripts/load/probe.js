import { subscribe } from "node:diagnostics_channel";
import { writeFileSync } from "node:fs";
import { monitorEventLoopDelay } from "node:perf_hooks";

const sampleIntervalMs = 1000;
const delay = monitorEventLoopDelay({ resolution: 10 });
let start;
let requests = 0;
let peakRss = 0;
let peakHeapUsed = 0;

function sampleMemory() {
  const { rss, heapUsed } = process.memoryUsage();
  peakRss = Math.max(peakRss, rss);
  peakHeapUsed = Math.max(peakHeapUsed, heapUsed);
}

function toMb(bytes) {
  return Math.round(bytes / 2 ** 20);
}

function toMs(nanoseconds) {
  return Math.round(nanoseconds / 1e4) / 100;
}

subscribe("http.server.request.start", () => {
  requests += 1;

  if (start) {
    return;
  }

  start = {
    time: performance.now(),
    cpu: process.cpuUsage(),
    rss: process.memoryUsage().rss,
  };
  delay.enable();
  setInterval(sampleMemory, sampleIntervalMs).unref();
});

process.on("exit", () => {
  if (!start || !process.env.PROBE_FILE) {
    return;
  }

  sampleMemory();
  const seconds = (performance.now() - start.time) / 1000;
  const cpu = process.cpuUsage(start.cpu);
  const cpuSeconds = (cpu.user + cpu.system) / 1e6;

  writeFileSync(
    process.env.PROBE_FILE,
    JSON.stringify({
      seconds: Math.round(seconds * 10) / 10,
      requests,
      cpuSeconds: Math.round(cpuSeconds * 10) / 10,
      cpuPercent: Math.round((cpuSeconds / seconds) * 100),
      cpuMsPerRequest: Math.round((cpuSeconds / requests) * 1e5) / 100,
      rssStartMb: toMb(start.rss),
      rssPeakMb: toMb(peakRss),
      heapUsedPeakMb: toMb(peakHeapUsed),
      eventLoopDelayMs: {
        p50: toMs(delay.percentile(50)),
        p99: toMs(delay.percentile(99)),
        max: toMs(delay.max),
      },
    }),
  );
});
