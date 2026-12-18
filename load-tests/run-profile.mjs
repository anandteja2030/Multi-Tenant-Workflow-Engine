import { spawn, spawnSync } from 'node:child_process';
import { closeSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { freemem, tmpdir, totalmem } from 'node:os';
import { join, resolve } from 'node:path';
import { analyzePersistedRun } from './lib/analysis.mjs';
import { startMockExternal } from './lib/mock-external.mjs';
import { PROFILES } from './lib/profiles.mjs';
import { runRecoveryScenario } from './lib/recovery-scenario.mjs';
import {
  REPO_ROOT,
  environmentInfo,
  findMongodPid,
  getFreePort,
  readProcessRss,
  readRuntimeMetrics,
  resolveK6,
  round,
  sleep,
  startApiServer,
  startMemorySampler,
  startMongoServer,
  summarizeK6Summary,
  summarizeRuntimeMetrics,
  tailFile,
} from './lib/runtime.mjs';
import { runWebsocketScenario } from './lib/websocket-scenario.mjs';
import { seedDataset } from './lib/workflows.mjs';

function parseArgs(argv) {
  const result = { profile: null, output: null };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--profile') {
      result.profile = argv[index + 1];
      index += 1;
    } else if (arg === '--output') {
      result.output = argv[index + 1];
      index += 1;
    }
  }
  if (!result.profile || !PROFILES[result.profile]) {
    throw new Error(`Use --profile with one of: ${Object.keys(PROFILES).join(', ')}`);
  }
  return result;
}

function normalizeTrend(values) {
  if (!values) return null;
  return {
    count: values.count ?? null,
    averageMs: typeof values.avg === 'number' ? round(values.avg) : null,
    minMs: typeof values.min === 'number' ? round(values.min) : null,
    p50Ms: typeof values.med === 'number' ? round(values.med) : null,
    p95Ms: typeof values['p(95)'] === 'number' ? round(values['p(95)']) : null,
    p99Ms: typeof values['p(99)'] === 'number' ? round(values['p(99)']) : null,
    maxMs: typeof values.max === 'number' ? round(values.max) : null,
  };
}

function rateOf(values) {
  if (!values) return null;
  if (typeof values.rate === 'number') return round(values.rate, 4);
  if (typeof values.value === 'number') return round(values.value, 4);
  const total = (values.passes ?? 0) + (values.fails ?? 0);
  return total > 0 ? round((values.passes ?? 0) / total, 4) : null;
}

function countOf(values) {
  if (!values) return 0;
  if (typeof values.count === 'number') return values.count;
  if (typeof values.passes === 'number') return values.passes;
  return 0;
}

function buildK6Load(k6Metrics, k6DurationMs) {
  if (!k6Metrics) return null;
  const attempts = countOf(k6Metrics.execution_attempts);
  const durationSeconds = Math.max(0.001, k6DurationMs / 1000);
  return {
    submittedAttempts: attempts,
    completedHttpRequests: countOf(k6Metrics.execution_http_ok) || null,
    httpOkRate: rateOf(k6Metrics.execution_http_ok),
    httpErrors: countOf(k6Metrics.execution_http_errors),
    httpConflicts409: countOf(k6Metrics.execution_http_conflicts),
    networkErrors: countOf(k6Metrics.execution_network_errors),
    expectedOutcomeRate: rateOf(k6Metrics.execution_expected),
    completed: countOf(k6Metrics.execution_completed_count),
    failed: countOf(k6Metrics.execution_failed_count),
    compensated: countOf(k6Metrics.execution_compensated_count),
    other: countOf(k6Metrics.execution_other_count),
    attemptsPerSecond: round(attempts / durationSeconds),
    requestDurationMs: normalizeTrend(k6Metrics.execution_request_duration),
    endToEndDurationMs: normalizeTrend(k6Metrics.execution_e2e_duration),
    dashboard: {
      tenantDurationMs: normalizeTrend(k6Metrics.dashboard_tenant_duration),
      tenantOkRate: rateOf(k6Metrics.dashboard_tenant_ok),
      platformDurationMs: normalizeTrend(k6Metrics.dashboard_platform_duration),
      platformOkRate: rateOf(k6Metrics.dashboard_platform_ok),
    },
    builtIn: {
      httpRequests: countOf(k6Metrics.http_reqs),
      httpRequestFailedRate: rateOf(k6Metrics.http_req_failed),
      iterations: countOf(k6Metrics.iterations),
      droppedIterations: countOf(k6Metrics.dropped_iterations),
      maxVus: k6Metrics.vus_max?.max ?? null,
    },
  };
}

function findMongodBinaryVersion() {
  const cacheDir = resolve(REPO_ROOT, 'node_modules/.cache/mongodb-memory-server');
  try {
    const filename = readdirSync(cacheDir).find(
      (name) => name.startsWith('mongod-') && !name.endsWith('.md5'),
    );
    if (!filename) return null;
    const result = spawnSync(resolve(cacheDir, filename), ['--version'], { encoding: 'utf8' });
    return result.status === 0 ? result.stdout.split('\n')[0].trim() : null;
  } catch {
    return null;
  }
}

function buildServerConfig(profileName, profile, k6Version) {
  const envOverrides = profile.serverEnv ?? {};
  const maxPoolSize = Number(process.env.LOAD_TEST_MAX_POOL_SIZE || '10');
  return {
    nodeEnv: 'production',
    apiPort: 'ephemeral local port',
    profile: profileName,
    rateLimitOverrides: {
      ipMaxPerMinute: 100_000,
      tenantMaxPerMinute: 100_000,
      note: 'In-memory rate limits are raised only for the load run so HTTP 429 does not mask application capacity. Production defaults remain 100 IP and 60 tenant/key per minute.',
    },
    mongodbMaxPoolSize: maxPoolSize,
    executionTimeoutMs: 30_000,
    autoDriveRetries: envOverrides.EXECUTION_AUTO_DRIVE_RETRIES ?? 'true',
    retrySchedulerPollIntervalMs: Number(envOverrides.RETRY_SCHEDULER_POLL_INTERVAL_MS || 1000),
    retrySchedulerBatchSize: Number(envOverrides.RETRY_SCHEDULER_BATCH_SIZE || 20),
    sandboxMaxConcurrentWorkers: Number(envOverrides.SANDBOX_MAX_CONCURRENT_WORKERS || 2),
    webSocketLimits: {
      maxConnectionsPerTenant: Number(envOverrides.WS_TRACE_MAX_CONNECTIONS_PER_TENANT || 20),
      maxSubscriptionsPerConnection: Number(envOverrides.WS_TRACE_MAX_SUBSCRIPTIONS_PER_CONNECTION || 20),
      maxSubscriptionsPerTenant: Number(envOverrides.WS_TRACE_MAX_SUBSCRIPTIONS_PER_TENANT || 100),
      messageRateMax: Number(envOverrides.WS_TRACE_MESSAGE_RATE_MAX || 30),
    },
    runtimeMetrics:
      'Enabled only by LOAD_TEST_METRICS_FILE. MongoDB command monitoring and event-loop delay sampling add measurement overhead.',
    loadTool: k6Version ? { name: 'k6', version: k6Version } : { name: 'Node.js + ws', version: process.version },
  };
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const profileName = args.profile;
  const profile = PROFILES[profileName];
  const outputPath =
    args.output ?? resolve(REPO_ROOT, 'load-tests/reports/local', `${profileName}.json`);
  mkdirSync(join(REPO_ROOT, 'load-tests/reports/local'), { recursive: true });

  const k6Info = profile.type === 'k6' ? resolveK6() : null;
  const hardware = environmentInfo();
  const mongodVersion = findMongodBinaryVersion();
  const tempDir = mkdtempSync(join(tmpdir(), 'wf-loadtest-'));
  const port = await getFreePort();
  const dbName = `workflow_engine_loadtest_${process.pid}_${Date.now().toString(36)}`;
  const manifestPath = join(tempDir, 'manifest.json');
  const manifest = {
    profile: profileName,
    label: profile.label,
    baseUrl: `http://127.0.0.1:${port}/api/v1`,
    wsUrl: `ws://127.0.0.1:${port}/api/v1/ws/executions`,
    ...(profile.k6 ? { k6: profile.k6 } : {}),
  };

  let mongo = null;
  let mock = null;
  let pepper = null;
  let activeServer = null;
  let tempCleanupDone = false;
  const createdServers = [];
  const serverLogFile = join(tempDir, 'server.log');
  const k6LogFile = join(tempDir, 'k6.log');
  const summaryFile = join(tempDir, 'k6-summary.json');
  const metricsBeforeFile = join(tempDir, 'runtime-metrics-before.jsonl');
  const metricsAfterFile = join(tempDir, 'runtime-metrics-after.jsonl');

  async function createServerInstance(metricsFile) {
    const instance = await startApiServer({
      port,
      mongoUri: mongo.uri,
      dbName,
      pepper,
      metricsFile,
      logFile: serverLogFile,
      envOverrides: profile.serverEnv ?? {},
    });
    createdServers.push(instance);
    await instance.waitForReady();
    return instance;
  }

  try {
    mock = await startMockExternal();
    mongo = await startMongoServer(dbName);
    const seeded = await seedDataset({
      uri: mongo.uri,
      dbName,
      mockBaseUrl: mock.baseUrl,
      tenants: profile.seed.tenants,
      perTenant: profile.seed.perTenant,
      pattern: profile.seed.pattern,
      issueAdminKeys: profile.seed.issueAdminKeys,
    });
    Object.assign(manifest, seeded.manifest);
    pepper = seeded.pepper;
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), { mode: 0o600 });

    const serverConfig = buildServerConfig(profileName, profile, k6Info?.version ?? null);
    const baseResult = {
      profile: profileName,
      label: profile.label,
      description: profile.description,
      generatedAt: new Date().toISOString(),
      concurrencyDefinition: null,
      environment: {
        ...hardware,
        database: {
          engine: 'MongoDB',
          version: mongodVersion,
          package: 'mongodb-memory-server',
          tier: 'local ephemeral standalone (wiredTiger), no replica set',
          dbNamePattern: 'workflow_engine_loadtest_<pid>_<time>',
          connectionPoolSize: serverConfig.mongodbMaxPoolSize,
        },
      },
      applicationConfig: serverConfig,
      seedDataset: {
        tenants: profile.seed.tenants,
        workflowsPerTenant: profile.seed.perTenant,
        workflowCount: manifest.workflows.length,
        workflowKinds: [...new Set(manifest.workflows.map((item) => item.kind))],
        seedPattern: profile.seed.pattern,
      },
    };

    if (profile.type === 'k6') {
      activeServer = await createServerInstance(metricsBeforeFile);
      const workflowScenario = profile.k6.workflow;
      const maxVus = workflowScenario.vus ?? Math.max(...workflowScenario.stages.map((stage) => stage.target));
      const dashboardVus = profile.k6.dashboard?.vus ?? 0;
      if (manifest.workflows.length < maxVus + dashboardVus) {
        throw new Error(
          `Profile ${profileName} needs at least ${maxVus + dashboardVus} workflows so every k6 VU maps to a unique workflow; seeded ${manifest.workflows.length}.`,
        );
      }
      baseResult.concurrencyDefinition = {
        metric: 'Virtual users (VUs) in k6. Each VU sends one execution request at a time to its own workflow.',
        submitted: 'execution_attempts counter: POST /api/v1/executions requests started by k6',
        active: 'VUs currently cycling requests; persisted peak overlap is also computed from execution createdAt-completedAt',
        executing: 'Persisted executions with startedAt-completedAt overlap; peak computed from MongoDB records',
        waiting: 'Executions in WAITING status during durable retry delay (scheduler profile) or RETRY_SCHEDULED nodes',
        completed: 'Terminal HTTP responses and persisted terminal executions by status',
        targetVus: maxVus,
        workflowCount: manifest.workflows.length,
      };

      const k6Env = {
        ...process.env,
        MANIFEST: manifestPath,
        LOAD_PROFILE: profileName,
        POLL_TIMEOUT_MS: String(profile.pollTimeoutMs ?? 15000),
        POLL_INTERVAL_MS: String(profile.pollIntervalMs ?? 250),
      };
      const logFd = openSync(k6LogFile, 'a');
      const k6Child = spawn(
        k6Info.binary,
        [
          'run',
          '--no-color',
          '--summary-trend-stats',
          'avg,min,med,p(90),p(95),p(99),max',
          '--summary-export',
          summaryFile,
          resolve(REPO_ROOT, 'load-tests/k6/workflow-load.js'),
        ],
        { cwd: REPO_ROOT, env: k6Env, stdio: ['ignore', logFd, logFd] },
      );
      closeSync(logFd);

      const memorySampler = startMemorySampler(
        [activeServer.pid, findMongodPid(), k6Child.pid].filter(Boolean),
        500,
      );
      let safetyStopReason = null;
      const totalMemoryBytes = totalmem();
      const minFreeBytes = Math.max(400 * 1024 * 1024, totalMemoryBytes * 0.08);
      const maxLoadGeneratorRss = Math.max(1200 * 1024 * 1024, totalMemoryBytes * 0.55);
      const maxServerRss = Math.max(1200 * 1024 * 1024, totalMemoryBytes * 0.5);
      const safetyTimer = setInterval(() => {
        if (k6Child.exitCode !== null) return;
        const available = freemem();
        const k6Rss = readProcessRss(k6Child.pid) ?? 0;
        const serverRss = readProcessRss(activeServer.pid) ?? 0;
        let reason = null;
        if (available < minFreeBytes) {
          reason = `low_system_memory_available_bytes:${available}`;
        } else if (k6Rss > maxLoadGeneratorRss) {
          reason = `k6_rss_bytes:${k6Rss}`;
        } else if (serverRss > maxServerRss) {
          reason = `api_server_rss_bytes:${serverRss}`;
        } else if (activeServer.child.exitCode !== null) {
          reason = 'api_server_exited_during_load';
        }
        if (reason) {
          safetyStopReason = reason;
          k6Child.kill('SIGTERM');
          const killTimer = setTimeout(() => {
            if (k6Child.exitCode === null) k6Child.kill('SIGKILL');
          }, 3000);
          killTimer.unref?.();
        }
      }, 100);

      const runStartMs = Date.now();
      const k6Exit = await new Promise((resolveExit) => {
        k6Child.once('exit', (code, signal) => resolveExit({ code, signal }));
      });
      clearInterval(safetyTimer);
      const k6EndMs = Date.now();
      const memorySummary = memorySampler.stop();
      const k6ExitCode = k6Exit.code;
      if (!safetyStopReason && k6ExitCode !== 0 && k6Exit.signal) {
        safetyStopReason = `load_generator_terminated_by_signal:${k6Exit.signal}`;
      }
      await sleep(500);
      const analysisEndMs = Date.now();

      let k6Metrics = null;
      let k6SummaryError = null;
      if (existsSync(summaryFile)) {
        try {
          k6Metrics = summarizeK6Summary(JSON.parse(readFileSync(summaryFile, 'utf8')));
        } catch (error) {
          k6SummaryError = error?.message ?? 'Could not parse k6 summary.';
        }
      } else {
        k6SummaryError = `k6 summary file is missing. Exit: ${JSON.stringify(k6Exit)}`;
      }

      let dlqInspection = null;
      if (profile.inspectDlq) {
        try {
          const inspectionKey = manifest.tenantKeys[manifest.workflows[0].tenantSlug];
          const inspectStart = Date.now();
          const dlqResponse = await fetch(`${activeServer.baseUrl}/dlq?limit=20&sort=-createdAt`, {
            headers: { Authorization: `Bearer ${inspectionKey}` },
            signal: AbortSignal.timeout(5000),
          });
          const dlqBody = await dlqResponse.json().catch(() => null);
          const rows = dlqBody?.data ?? [];
          dlqInspection = {
            endpoint: 'GET /api/v1/dlq?limit=20&sort=-createdAt',
            httpStatus: dlqResponse.status,
            durationMs: Date.now() - inspectStart,
            returnedRecords: rows.length,
            openInPage: rows.filter((row) => row.status === 'OPEN').length,
            categoriesInPage: rows.reduce((counts, row) => {
              const key = row.failureCategory ?? 'UNKNOWN';
              counts[key] = (counts[key] ?? 0) + 1;
              return counts;
            }, {}),
            pagination: dlqBody?.pagination ?? null,
          };
        } catch (error) {
          dlqInspection = { error: error?.message ?? 'DLQ inspection failed.' };
        }
      }

      await activeServer.stop('SIGTERM');
      activeServer = null;

      const runtimeSamples = readRuntimeMetrics(metricsBeforeFile);
      const analysis = await analyzePersistedRun({
        uri: mongo.uri,
        dbName,
        startMs: runStartMs,
        endMs: analysisEndMs,
      });

      const progressLines = existsSync(k6LogFile)
        ? readFileSync(k6LogFile, 'utf8')
            .split('\n')
            .filter((line) => /running \(/.test(line) && /VUs,/.test(line))
        : [];
      const observedVus = progressLines
        .map((line) => /running \([^)]*\), (\d+)\/\d+ VUs/.exec(line))
        .filter(Boolean)
        .map((match) => Number(match[1]));
      const k6Progress = {
        maxObservedVus: observedVus.length > 0 ? Math.max(...observedVus) : null,
        lastLine: progressLines[progressLines.length - 1] ?? null,
      };
      const k6Load = buildK6Load(k6Metrics, k6EndMs - runStartMs);
      baseResult.durationMs = k6EndMs - runStartMs;
      baseResult.runWindow = {
        startedAt: new Date(runStartMs).toISOString(),
        endedAt: new Date(k6EndMs).toISOString(),
      };
      baseResult.k6 = {
        exitCode: k6ExitCode,
        signal: k6Exit.signal,
        summaryError: k6SummaryError,
        metrics: k6Metrics,
        logTailOnError: k6ExitCode === 0 ? null : tailFile(k6LogFile, 20),
        progress: k6Progress,
      };
      baseResult.load = k6Load;
      baseResult.dlqInspection = dlqInspection;
      baseResult.safetyStopReason = safetyStopReason;
      baseResult.persisted = analysis;
      baseResult.serverMetrics = summarizeRuntimeMetrics(runtimeSamples);
      baseResult.memorySamples = memorySummary;
      baseResult.mockExternal = mock.stats();
      baseResult.stopping = {
        server: 'SIGTERM after k6 finished',
        cleanup: 'Temporary database, manifest, keys, logs, and metrics files are removed.',
      };

      if (k6ExitCode !== 0 && !safetyStopReason) {
        throw new Error(
          `k6 failed with exit code ${k6ExitCode}. Log tail:\n${tailFile(k6LogFile, 30)}`,
        );
      }
    } else if (profile.type === 'websocket') {
      activeServer = await createServerInstance(metricsAfterFile);
      baseResult.concurrencyDefinition = {
        metric: 'Concurrent authenticated WebSocket connections, one subscription per connection, one unique workflow per execution.',
        submitted: 'POST /api/v1/executions requests started for 100 workflows',
        active: 'Open WebSocket connections and accepted subscriptions',
        executing: '1.5-second delay executions while subscribers are attached',
        waiting: 'Not applicable (no retry workflow in this profile)',
        completed: 'EXECUTION_COMPLETED events received and persisted COMPLETED executions',
        targetConnections: manifest.workflows.length,
      };
      const runStartMs = Date.now();
      const memorySampler = startMemorySampler([activeServer.pid, findMongodPid()].filter(Boolean), 250);
      const websocket = await runWebsocketScenario({ manifest, server: activeServer });
      const memorySummary = memorySampler.stop();
      await sleep(300);
      const analysisEndMs = Date.now();
      await activeServer.stop('SIGTERM');
      activeServer = null;
      const runtimeSamples = readRuntimeMetrics(metricsAfterFile);
      const analysis = await analyzePersistedRun({
        uri: mongo.uri,
        dbName,
        startMs: runStartMs,
        endMs: analysisEndMs,
      });
      baseResult.durationMs = analysisEndMs - runStartMs;
      baseResult.load = { websocket };
      baseResult.persisted = analysis;
      baseResult.serverMetrics = summarizeRuntimeMetrics(runtimeSamples);
      baseResult.memorySamples = memorySummary;
      baseResult.mockExternal = mock.stats();
    } else if (profile.type === 'recovery') {
      activeServer = await createServerInstance(metricsBeforeFile);
      baseResult.concurrencyDefinition = {
        metric: 'Single forced restart with one running long-delay execution and one WAITING durable retry execution.',
        submitted: 'Two API execution submissions',
        active: 'One interrupted execution and one waiting retry',
        executing: 'One 5-second delay execution before SIGKILL',
        waiting: 'One transient HTTP retry in WAITING before SIGKILL',
        completed: 'Terminal persisted statuses after restart and retry scheduler resume',
        targetConnections: 0,
      };

      let restartMetricsFile = metricsBeforeFile;
      const recovery = await runRecoveryScenario({
        manifest,
        apiBase: activeServer.baseUrl,
        killServer: async () => {
          await activeServer.kill();
        },
        startServer: async () => {
          restartMetricsFile = metricsAfterFile;
          activeServer = await createServerInstance(restartMetricsFile);
        },
      });
      await sleep(200);
      const analysisEndMs = Date.now();
      await activeServer.stop('SIGTERM');
      activeServer = null;
      const analysis = await analyzePersistedRun({
        uri: mongo.uri,
        dbName,
        startMs: recovery.startedAtMs,
        endMs: analysisEndMs,
      });
      baseResult.durationMs = analysisEndMs - recovery.startedAtMs;
      baseResult.recovery = recovery;
      baseResult.persisted = analysis;
      baseResult.serverMetricsBeforeKill = summarizeRuntimeMetrics(
        readRuntimeMetrics(recovery.killAtMs ? metricsBeforeFile : restartMetricsFile),
      );
      baseResult.serverMetricsAfterRestart = summarizeRuntimeMetrics(
        readRuntimeMetrics(restartMetricsFile),
      );
      baseResult.mockExternal = mock.stats();
    }

    writeFileSync(outputPath, `${JSON.stringify(baseResult, null, 2)}\n`, 'utf8');
    const summaryLine = {
      profile: profileName,
      output: outputPath,
      durationMs: baseResult.durationMs,
      submitted: baseResult.load?.submittedAttempts ?? baseResult.load?.websocket?.connectionAttempts ?? 2,
      httpOkRate: baseResult.load?.httpOkRate ?? null,
      expectedOutcomeRate: baseResult.load?.expectedOutcomeRate ?? null,
      requestP50Ms: baseResult.load?.requestDurationMs?.p50Ms ?? null,
      requestP95Ms: baseResult.load?.requestDurationMs?.p95Ms ?? null,
      requestP99Ms: baseResult.load?.requestDurationMs?.p99Ms ?? null,
      peakExecuting: baseResult.persisted?.executions?.peakConcurrentExecuting ?? null,
      peakActive: baseResult.persisted?.executions?.peakConcurrentActive ?? null,
      safetyStopReason: baseResult.safetyStopReason ?? null,
    };
    console.log(JSON.stringify(summaryLine, null, 2));
  } catch (error) {
    console.error(`Load profile ${profileName} failed: ${error?.message ?? error}`);
    if (existsSync(serverLogFile)) console.error(`Server log tail:\n${tailFile(serverLogFile, 25)}`);
    if (existsSync(k6LogFile)) console.error(`k6 log tail:\n${tailFile(k6LogFile, 25)}`);
    process.exitCode = 1;
  } finally {
    for (const instance of createdServers.reverse()) {
      if (instance.child.exitCode === null && instance.child.signalCode === null) {
        await instance.stop('SIGKILL').catch(() => {});
      }
    }
    if (mock) await mock.close().catch(() => {});
    if (mongo) await mongo.stop().catch(() => {});
    if (!tempCleanupDone) {
      rmSync(tempDir, { recursive: true, force: true });
      tempCleanupDone = true;
    }
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
