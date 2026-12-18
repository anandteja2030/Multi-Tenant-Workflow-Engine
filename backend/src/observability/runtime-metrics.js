import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { monitorEventLoopDelay, performance } from 'node:perf_hooks';

const IGNORED_COMMANDS = new Set([
  'hello',
  'ismaster',
  'isMaster',
  'ping',
  'endSessions',
  'buildInfo',
  'getParameter',
  'saslStart',
  'saslContinue',
  'connectionStatus',
]);

const LINEAR_BUCKET_COUNT = 1000;
const LINEAR_STEP_MS = 0.1;
const EXPONENTIAL_START_MS = LINEAR_BUCKET_COUNT * LINEAR_STEP_MS;
const EXPONENTIAL_RATIO = 1.05;
const MAX_BUCKETS = 1200;

function round(value, digits = 2) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function bucketIndex(ms) {
  const safe = Number.isFinite(ms) && ms > 0 ? ms : 0;
  if (safe <= EXPONENTIAL_START_MS) {
    return Math.min(LINEAR_BUCKET_COUNT - 1, Math.floor(safe / LINEAR_STEP_MS));
  }
  const exponential = Math.floor(
    Math.log(safe / EXPONENTIAL_START_MS) / Math.log(EXPONENTIAL_RATIO),
  );
  return Math.min(MAX_BUCKETS, LINEAR_BUCKET_COUNT + exponential);
}

function bucketLowerBound(index) {
  if (index < LINEAR_BUCKET_COUNT) {
    return index * LINEAR_STEP_MS;
  }
  return EXPONENTIAL_START_MS * EXPONENTIAL_RATIO ** (index - LINEAR_BUCKET_COUNT);
}

/**
 * Bounded log-linear latency histogram. Values up to 100 ms have 0.1 ms
 * resolution; larger values use 5 percent buckets. This keeps command
 * monitoring memory and CPU bounded during stress runs.
 */
class LatencyHistogram {
  constructor() {
    this.count = 0;
    this.failed = 0;
    this.sum = 0;
    this.max = 0;
    this.buckets = new Uint32Array(MAX_BUCKETS + 1);
  }

  observe(durationMs, failed = false) {
    const safe = Number.isFinite(durationMs) && durationMs > 0 ? durationMs : 0;
    this.count += 1;
    if (failed) this.failed += 1;
    this.sum += safe;
    if (safe > this.max) this.max = safe;
    this.buckets[bucketIndex(safe)] += 1;
  }

  quantile(fraction) {
    if (this.count === 0) return null;
    const rank = Math.max(1, Math.ceil(this.count * fraction));
    let seen = 0;
    for (let index = 0; index <= MAX_BUCKETS; index += 1) {
      seen += this.buckets[index];
      if (seen >= rank) {
        const upper =
          index >= MAX_BUCKETS
            ? this.max
            : Math.min(this.max, bucketLowerBound(index + 1));
        return Math.max(bucketLowerBound(index), Math.min(this.max, upper));
      }
    }
    return this.max;
  }

  snapshot() {
    if (this.count === 0) {
      return {
        count: 0,
        failed: 0,
        averageMs: null,
        p50Ms: null,
        p95Ms: null,
        p99Ms: null,
        maxMs: null,
      };
    }
    return {
      count: this.count,
      failed: this.failed,
      averageMs: round(this.sum / this.count),
      p50Ms: round(this.quantile(0.5)),
      p95Ms: round(this.quantile(0.95)),
      p99Ms: round(this.quantile(0.99)),
      maxMs: round(this.max),
    };
  }
}

// Process-wide sandbox gauges read by the optional load-test metrics writer.
const sandboxState = {
  activeWorkers: 0,
  peakWorkers: 0,
  workersStarted: 0,
  concurrencyRejections: 0,
};

const webSocketState = {
  activeConnections: 0,
  peakConnections: 0,
  activeSubscriptions: 0,
  peakSubscriptions: 0,
};

export function noteSandboxWorkerStarted() {
  sandboxState.activeWorkers += 1;
  sandboxState.workersStarted += 1;
  if (sandboxState.activeWorkers > sandboxState.peakWorkers) {
    sandboxState.peakWorkers = sandboxState.activeWorkers;
  }
}

export function noteSandboxWorkerStopped() {
  if (sandboxState.activeWorkers > 0) sandboxState.activeWorkers -= 1;
}

export function noteSandboxConcurrencyRejected() {
  sandboxState.concurrencyRejections += 1;
}

export function noteWebSocketConnectionOpened() {
  webSocketState.activeConnections += 1;
  if (webSocketState.activeConnections > webSocketState.peakConnections) {
    webSocketState.peakConnections = webSocketState.activeConnections;
  }
}

export function noteWebSocketConnectionClosed() {
  if (webSocketState.activeConnections > 0) webSocketState.activeConnections -= 1;
}

export function noteWebSocketSubscriptionAdded() {
  webSocketState.activeSubscriptions += 1;
  if (webSocketState.activeSubscriptions > webSocketState.peakSubscriptions) {
    webSocketState.peakSubscriptions = webSocketState.activeSubscriptions;
  }
}

export function noteWebSocketSubscriptionRemoved() {
  if (webSocketState.activeSubscriptions > 0) webSocketState.activeSubscriptions -= 1;
}

/**
 * Optional runtime metrics writer enabled only by LOAD_TEST_METRICS_FILE.
 * It writes JSON Lines samples for the API process; no HTTP endpoint or new
 * service is added. Production runs without the environment variable do not
 * start this collector and do not enable MongoDB command monitoring.
 */
export function startRuntimeMetrics({
  connection,
  outputPath,
  intervalMs = 1000,
  logger = null,
} = {}) {
  if (!outputPath || !connection) return null;

  const client = connection.getClient();
  if (!client) return null;

  mkdirSync(dirname(outputPath), { recursive: true });
  writeFileSync(outputPath, '', 'utf8');

  const eventLoop = monitorEventLoopDelay({ resolution: 10 });
  eventLoop.enable();

  const cumulative = {
    all: new LatencyHistogram(),
    byCommand: new Map(),
  };
  let interval = {
    all: new LatencyHistogram(),
    byCommand: new Map(),
  };

  const inFlight = new Map();
  const pool = {
    maxPoolSize: client.options?.maxPoolSize ?? null,
    openConnections: 0,
    checkedOut: 0,
    maxCheckedOut: 0,
    createdTotal: 0,
    closedTotal: 0,
    checkOutFailedTotal: 0,
  };

  function recordCommand(command, durationMs, failed = false) {
    cumulative.all.observe(durationMs, failed);
    interval.all.observe(durationMs, failed);
    for (const store of [cumulative.byCommand, interval.byCommand]) {
      if (!store.has(command)) store.set(command, new LatencyHistogram());
      store.get(command).observe(durationMs, failed);
    }
  }

  function onCommandStarted(event) {
    if (!event || IGNORED_COMMANDS.has(event.commandName)) return;
    inFlight.set(event.requestId, {
      command: event.commandName,
      startedAt: performance.now(),
    });
  }

  function onCommandSucceeded(event) {
    const entry = inFlight.get(event?.requestId);
    if (!entry) return;
    inFlight.delete(event.requestId);
    recordCommand(entry.command, performance.now() - entry.startedAt, false);
  }

  function onCommandFailed(event) {
    const entry = inFlight.get(event?.requestId);
    if (!entry) return;
    inFlight.delete(event.requestId);
    recordCommand(entry.command, performance.now() - entry.startedAt, true);
  }

  function onPoolCreated(event) {
    if (event?.options?.maxPoolSize !== undefined) {
      pool.maxPoolSize = event.options.maxPoolSize;
    }
  }

  client.on('commandStarted', onCommandStarted);
  client.on('commandSucceeded', onCommandSucceeded);
  client.on('commandFailed', onCommandFailed);
  client.on('connectionPoolCreated', onPoolCreated);
  client.on('connectionCreated', () => {
    pool.openConnections += 1;
    pool.createdTotal += 1;
  });
  client.on('connectionClosed', () => {
    pool.openConnections = Math.max(0, pool.openConnections - 1);
    pool.closedTotal += 1;
  });
  client.on('connectionCheckedOut', () => {
    pool.checkedOut += 1;
    if (pool.checkedOut > pool.maxCheckedOut) pool.maxCheckedOut = pool.checkedOut;
  });
  client.on('connectionCheckedIn', () => {
    pool.checkedOut = Math.max(0, pool.checkedOut - 1);
  });
  client.on('connectionCheckOutFailed', () => {
    pool.checkOutFailedTotal += 1;
  });

  let lastFlushAt = performance.now();
  let lastCpu = process.cpuUsage();
  let stopped = false;

  function commandSnapshot(store) {
    const result = {};
    for (const command of [...store.keys()].sort()) {
      result[command] = store.get(command).snapshot();
    }
    return result;
  }

  function flush() {
    if (stopped) return;
    try {
      const now = performance.now();
      const elapsedMs = Math.max(1, now - lastFlushAt);
      lastFlushAt = now;

      const cpuDiff = process.cpuUsage(lastCpu);
      lastCpu = process.cpuUsage();
      const userMs = cpuDiff.user / 1000;
      const systemMs = cpuDiff.system / 1000;
      const memory = process.memoryUsage();

      const loopP50 = Number.isFinite(eventLoop.percentile(50))
        ? eventLoop.percentile(50) / 1e6
        : 0;
      const loopP95 = Number.isFinite(eventLoop.percentile(95))
        ? eventLoop.percentile(95) / 1e6
        : 0;
      const loopP99 = Number.isFinite(eventLoop.percentile(99))
        ? eventLoop.percentile(99) / 1e6
        : 0;
      const loopMean = Number.isFinite(eventLoop.mean) ? eventLoop.mean / 1e6 : 0;
      const loopMax = Number.isFinite(eventLoop.max) ? eventLoop.max / 1e6 : 0;
      eventLoop.reset();

      const sample = {
        timestamp: new Date().toISOString(),
        pid: process.pid,
        uptimeSec: round(process.uptime(), 1),
        intervalMs: round(elapsedMs, 1),
        eventLoopDelayMs: {
          mean: round(loopMean),
          p50: round(loopP50),
          p95: round(loopP95),
          p99: round(loopP99),
          max: round(loopMax),
        },
        cpu: {
          userMs: round(userMs),
          systemMs: round(systemMs),
          percent: round((userMs + systemMs) / elapsedMs * 100),
        },
        memory: {
          rssBytes: memory.rss,
          heapUsedBytes: memory.heapUsed,
          heapTotalBytes: memory.heapTotal,
          externalBytes: memory.external,
        },
        mongo: {
          cumulative: {
            all: cumulative.all.snapshot(),
            byCommand: commandSnapshot(cumulative.byCommand),
          },
          interval: {
            all: interval.all.snapshot(),
            byCommand: commandSnapshot(interval.byCommand),
          },
          pool: { ...pool },
        },
        sandbox: { ...sandboxState },
        webSocket: { ...webSocketState },
      };

      appendFileSync(outputPath, `${JSON.stringify(sample)}\n`, 'utf8');
      interval = { all: new LatencyHistogram(), byCommand: new Map() };
    } catch (error) {
      logger?.warn?.({ errorName: error?.name }, 'Runtime metrics flush failed');
    }
  }

  const timer = setInterval(flush, intervalMs);
  timer.unref?.();

  return Object.freeze({
    flush,
    stop() {
      if (stopped) return;
      flush();
      stopped = true;
      clearInterval(timer);
      eventLoop.disable();
      client.off('commandStarted', onCommandStarted);
      client.off('commandSucceeded', onCommandSucceeded);
      client.off('commandFailed', onCommandFailed);
      client.off('connectionPoolCreated', onPoolCreated);
    },
  });
}
