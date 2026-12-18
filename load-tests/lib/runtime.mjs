import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:net';
import { cpus, freemem, totalmem } from 'node:os';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { MongoMemoryServer } from 'mongodb-memory-server';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export function round(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export function sleep(ms) {
  return new Promise((resolveValue) => setTimeout(resolveValue, ms));
}

export function percentileStats(values) {
  const numeric = values
    .filter((value) => typeof value === 'number' && Number.isFinite(value))
    .sort((a, b) => a - b);
  if (numeric.length === 0) {
    return { count: 0, minMs: null, averageMs: null, p50Ms: null, p95Ms: null, p99Ms: null, maxMs: null };
  }
  const quantile = (fraction) => {
    if (numeric.length === 1) return numeric[0];
    const position = (numeric.length - 1) * fraction;
    const low = Math.floor(position);
    const high = Math.ceil(position);
    return numeric[low] + (numeric[high] - numeric[low]) * (position - low);
  };
  const sum = numeric.reduce((total, value) => total + value, 0);
  return {
    count: numeric.length,
    minMs: round(numeric[0]),
    averageMs: round(sum / numeric.length),
    p50Ms: round(quantile(0.5)),
    p95Ms: round(quantile(0.95)),
    p99Ms: round(quantile(0.99)),
    maxMs: round(numeric[numeric.length - 1]),
  };
}

export function computePeakOverlap(intervals) {
  const events = [];
  for (const interval of intervals) {
    if (!interval.startMs || !interval.endMs || interval.endMs < interval.startMs) continue;
    events.push({ time: interval.startMs, delta: 1 });
    events.push({ time: interval.endMs, delta: -1 });
  }
  events.sort((a, b) => (a.time === b.time ? a.delta - b.delta : a.time - b.time));
  let active = 0;
  let peak = 0;
  for (const event of events) {
    active += event.delta;
    if (active > peak) peak = active;
  }
  return peak;
}

export async function getFreePort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolvePort(port));
    });
  });
}

export function resolveK6() {
  const binary = process.env.K6_BIN || 'k6';
  const probe = spawnSync(binary, ['version'], { encoding: 'utf8' });
  if (probe.error || probe.status !== 0) {
    throw new Error(
      `k6 is not available. Install k6 v2.4.0 or set K6_BIN to the k6 binary. ${probe.error?.message ?? probe.stderr ?? ''}`,
    );
  }
  return { binary, version: probe.stdout.trim().split('\n')[0] };
}

export function environmentInfo() {
  const cpuList = cpus();
  return {
    hostname: process.env.HOSTNAME || 'local-sandbox',
    platform: process.platform,
    release: process.release?.name
      ? `${process.release.name} ${process.version}`
      : process.version,
    kernel: spawnSync('uname', ['-srm'], { encoding: 'utf8' }).stdout.trim(),
    cpuCount: cpuList.length,
    cpuModel: cpuList[0]?.model ?? 'unknown',
    totalMemoryBytes: totalmem(),
    freeMemoryAtStartBytes: freemem(),
    nodeVersion: process.version,
    npmVersion: process.env.npm_config_user_agent?.split(' ')[0] ?? null,
    loadTestStartedAt: new Date().toISOString(),
  };
}

export async function startMongoServer(dbName) {
  if (!/loadtest/i.test(dbName)) {
    throw new Error('Refusing to start a load-test database without "loadtest" in its name.');
  }
  const mongo = await MongoMemoryServer.create({
    instance: { dbName, storageEngine: 'wiredTiger' },
  });
  const uri = mongo.getUri(dbName);
  return {
    mongo,
    uri,
    dbName,
    async stop() {
      await mongo.stop();
    },
  };
}

export async function startApiServer({
  port,
  mongoUri,
  dbName,
  pepper,
  metricsFile,
  logFile,
  envOverrides = {},
}) {
  const baseEnv = {
    NODE_ENV: 'production',
    PORT: String(port),
    MONGODB_URI: mongoUri,
    MONGODB_DB_NAME: dbName,
    MONGODB_MAX_POOL_SIZE: process.env.LOAD_TEST_MAX_POOL_SIZE || '10',
    API_KEY_PEPPER: pepper,
    API_KEY_PEPPER_VERSION: '1',
    CLIENT_ORIGIN: 'http://127.0.0.1:5173',
    TRUST_PROXY_HOPS: '0',
    // Load tests override only the in-memory rate limits so 429 responses do
    // not mask application capacity. Production defaults stay unchanged.
    RATE_LIMIT_IP_WINDOW_MS: '60000',
    RATE_LIMIT_IP_MAX: '100000',
    RATE_LIMIT_TENANT_WINDOW_MS: '60000',
    RATE_LIMIT_TENANT_MAX: '100000',
    LOAD_TEST_METRICS_FILE: metricsFile,
    // Load tests call only the local mock external server.
    HTTP_TASK_ALLOW_PRIVATE_NETWORK: 'true',
    ...envOverrides,
  };

  const logFd = openSync(logFile, 'a');
  const child = spawn(process.execPath, ['backend/src/server.js'], {
    cwd: REPO_ROOT,
    env: { ...process.env, ...baseEnv },
    stdio: ['ignore', logFd, logFd],
  });
  closeSync(logFd);

  const exited = new Promise((resolveExit) => {
    child.once('exit', (code, signal) => resolveExit({ code, signal }));
  });

  const baseUrl = `http://127.0.0.1:${port}/api/v1`;

  async function waitForReady(timeoutMs = 30_000) {
    const deadline = Date.now() + timeoutMs;
    let exitedEarly = null;
    exited.then((result) => {
      exitedEarly = result;
    });
    while (Date.now() < deadline) {
      if (exitedEarly) {
        const tail = tailFile(logFile);
        throw new Error(
          `API server exited before readiness (${JSON.stringify(exitedEarly)}). Log tail:\n${tail}`,
        );
      }
      try {
        const response = await fetch(`${baseUrl}/ready`);
        if (response.status === 200) return;
      } catch {
        // The port is not accepting connections yet.
      }
      await sleep(50);
    }
    throw new Error(`API server did not become ready in ${timeoutMs} ms. Log tail:\n${tailFile(logFile)}`);
  }

  async function waitForExit(timeoutMs = 10_000) {
    if (child.exitCode !== null || child.signalCode !== null) {
      return { code: child.exitCode, signal: child.signalCode };
    }
    return Promise.race([
      exited,
      sleep(timeoutMs).then(() => null),
    ]);
  }

  async function stop(signal = 'SIGTERM') {
    if (child.exitCode !== null || child.signalCode !== null) {
      return { code: child.exitCode, signal: child.signalCode };
    }
    child.kill(signal);
    const result = await waitForExit(10_000);
    if (result === null) {
      child.kill('SIGKILL');
      return waitForExit(5000);
    }
    return result;
  }

  async function kill() {
    return stop('SIGKILL');
  }

  return {
    child,
    pid: child.pid,
    port,
    baseUrl,
    wsUrl: `ws://127.0.0.1:${port}/api/v1/ws/executions`,
    logFile,
    metricsFile,
    waitForReady,
    waitForExit,
    stop,
    kill,
  };
}

export function tailFile(filePath, maxLines = 25) {
  try {
    const content = readFileSync(filePath, 'utf8').trim().split('\n');
    return content.slice(-maxLines).join('\n');
  } catch {
    return '(no log file)';
  }
}

export function readRuntimeMetrics(filePath) {
  if (!filePath || !existsSync(filePath)) return [];
  const lines = readFileSync(filePath, 'utf8').split('\n').filter(Boolean);
  const samples = [];
  for (const line of lines) {
    try {
      samples.push(JSON.parse(line));
    } catch {
      // Ignore a partial line after a hard process kill.
    }
  }
  return samples;
}

export function summarizeRuntimeMetrics(samples) {
  if (samples.length === 0) return null;
  const last = samples[samples.length - 1];
  const avg = (values) =>
    values.length === 0 ? null : values.reduce((total, value) => total + value, 0) / values.length;
  const eventLoopMeans = samples.map((sample) => sample.eventLoopDelayMs?.mean ?? 0);
  const eventLoopP95s = samples.map((sample) => sample.eventLoopDelayMs?.p95 ?? 0);
  const eventLoopP99s = samples.map((sample) => sample.eventLoopDelayMs?.p99 ?? 0);
  const eventLoopMax = samples.map((sample) => sample.eventLoopDelayMs?.max ?? 0);
  const cpuPercents = samples.map((sample) => sample.cpu?.percent ?? 0);
  const rss = samples.map((sample) => sample.memory?.rssBytes ?? 0);
  const heapUsed = samples.map((sample) => sample.memory?.heapUsedBytes ?? 0);
  const poolMaxCheckedOut = Math.max(
    0,
    ...samples.map((sample) => sample.mongo?.pool?.maxCheckedOut ?? 0),
  );
  const poolMaxSize = last.mongo?.pool?.maxPoolSize ?? null;
  const checkOutFailures = Math.max(
    0,
    ...samples.map((sample) => sample.mongo?.pool?.checkOutFailedTotal ?? 0),
  );
  const sandbox = last.sandbox ?? {};
  const webSocket = last.webSocket ?? {};
  const totalCpuMs = samples.reduce(
    (total, sample) => total + (sample.cpu?.userMs ?? 0) + (sample.cpu?.systemMs ?? 0),
    0,
  );

  return {
    sampleCount: samples.length,
    windowStart: samples[0].timestamp,
    windowEnd: last.timestamp,
    eventLoopDelayMs: {
      averageMeanMs: round(avg(eventLoopMeans)),
      peakMeanMs: round(Math.max(...eventLoopMeans)),
      peakP95Ms: round(Math.max(...eventLoopP95s)),
      peakP99Ms: round(Math.max(...eventLoopP99s)),
      maxMs: round(Math.max(...eventLoopMax)),
    },
    cpu: {
      averagePercentOfOneCore: round(avg(cpuPercents)),
      peakPercentOfOneCore: round(Math.max(...cpuPercents)),
      totalCpuMs: round(totalCpuMs),
    },
    memory: {
      rssAverageBytes: Math.round(avg(rss) ?? 0),
      rssMaxBytes: Math.max(...rss),
      heapUsedMaxBytes: Math.max(...heapUsed),
    },
    mongo: {
      commands: last.mongo?.cumulative?.all ?? null,
      byCommand: last.mongo?.cumulative?.byCommand ?? {},
      pool: {
        maxPoolSize: poolMaxSize,
        maxCheckedOut: poolMaxCheckedOut,
        checkOutFailedTotal: checkOutFailures,
      },
    },
    sandbox: {
      activeWorkersAtEnd: sandbox.activeWorkers ?? 0,
      peakWorkers: sandbox.peakWorkers ?? 0,
      workersStarted: sandbox.workersStarted ?? 0,
      concurrencyRejections: sandbox.concurrencyRejections ?? 0,
    },
    webSocket: {
      activeConnectionsAtEnd: webSocket.activeConnections ?? 0,
      peakConnections: webSocket.peakConnections ?? 0,
      activeSubscriptionsAtEnd: webSocket.activeSubscriptions ?? 0,
      peakSubscriptions: webSocket.peakSubscriptions ?? 0,
    },
  };
}

export function summarizeK6Summary(summary) {
  if (!summary?.metrics) return null;
  const metrics = {};
  for (const [name, value] of Object.entries(summary.metrics)) {
    metrics[name] = value ?? null;
  }
  return metrics;
}

function readProcStatus(pid) {
  try {
    const status = readFileSync(`/proc/${pid}/status`, 'utf8');
    const rss = /^VmRSS:\s+(\d+)\s+kB/m.exec(status);
    const ppid = /^PPid:\s+(\d+)/m.exec(status);
    return {
      rssBytes: rss ? Number(rss[1]) * 1024 : null,
      ppid: ppid ? Number(ppid[1]) : null,
    };
  } catch {
    return null;
  }
}

export function readProcessRss(pid) {
  return readProcStatus(pid)?.rssBytes ?? null;
}

function readProcComm(pid) {
  try {
    return readFileSync(`/proc/${pid}/comm`, 'utf8').trim();
  } catch {
    return null;
  }
}

function findMongodPid() {
  try {
    const entries = readdirSync('/proc');
    for (const entry of entries) {
      if (!/^\d+$/.test(entry)) continue;
      const status = readProcStatus(Number(entry));
      if (!status || status.ppid !== process.pid) continue;
      const comm = readProcComm(Number(entry));
      if (comm && comm.includes('mongod')) return Number(entry);
    }
  } catch {
    // /proc may not be available in all environments.
  }
  return null;
}

/** Samples process RSS from /proc at a bounded interval. */
export function startMemorySampler(pids, intervalMs = 500) {
  const targets = pids.filter((pid) => Number.isInteger(pid) && pid > 0);
  const samples = targets.map(() => []);
  const timer = setInterval(() => {
    targets.forEach((pid, index) => {
      const status = readProcStatus(pid);
      if (status?.rssBytes) samples[index].push(status.rssBytes);
    });
  }, intervalMs);
  timer.unref?.();

  return {
    stop() {
      clearInterval(timer);
      return targets.map((pid, index) => {
        const values = samples[index];
        const average =
          values.length === 0
            ? null
            : Math.round(values.reduce((total, value) => total + value, 0) / values.length);
        return {
          pid,
          sampleCount: values.length,
          rssAverageBytes: average,
          rssMaxBytes: values.length === 0 ? null : Math.max(...values),
        };
      });
    },
  };
}

export { findMongodPid };
