import { createServer } from 'node:http';
import { hostname } from 'node:os';
import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger, redactSensitiveText } from './config/logger.js';
import {
  connectDatabase,
  disconnectDatabase,
  getDatabase,
  isDatabaseConnected,
} from './db/connection.js';
import { startRuntimeMetrics } from './observability/runtime-metrics.js';
import { recoverInterruptedExecutionsForAllTenants } from './modules/execution/recovery.js';
import { createExecutionServiceForModels } from './modules/execution/execution.service.js';
import { attachExecutionTraceGateway } from './modules/tracing/trace.gateway.js';
import { createTracePublisher } from './modules/tracing/trace.publisher.js';
import { createRetryScheduler } from './modules/reliability/retry.scheduler.js';
import { createScheduleScheduler } from './modules/workflows/schedule.scheduler.js';

const SERVICE_ROLE = env.PROCESS_ROLE;
const IS_API_ROLE = SERVICE_ROLE === 'all' || SERVICE_ROLE === 'api';
const IS_WORKER_ROLE = SERVICE_ROLE === 'worker';
const SHUTDOWN_TIMEOUT_MS = 10_000;
const WORKER_ID = `${hostname()}-${process.pid}`;

if (!env.API_KEY_PEPPER && IS_API_ROLE) {
  logger.error(
    'API_KEY_PEPPER is required to start the API server. Set it to at least 32 characters.',
  );
  process.exit(1);
}

if (!env.MONGODB_URI) {
  logger.error('MONGODB_URI is required to start the service.');
  process.exit(1);
}

let app = null;
let server = null;
let traceGateway = null;
let retryScheduler = null;
let scheduleScheduler = null;
let runtimeMetrics = null;
let workerHealthServer = null;
let shuttingDown = false;

function sendJson(response, statusCode, payload) {
  response.statusCode = statusCode;
  response.setHeader('content-type', 'application/json');
  response.end(JSON.stringify(payload));
}

function createRetrySchedulerConfig() {
  return {
    pollIntervalMs: env.RETRY_SCHEDULER_POLL_INTERVAL_MS,
    batchSize: env.RETRY_SCHEDULER_BATCH_SIZE,
    claimTtlMs: env.RETRY_CLAIM_TTL_MS,
    concurrency: env.WORKER_CONCURRENCY,
  };
}

async function startWorkerHealthServer() {
  await new Promise((resolve, reject) => {
    workerHealthServer = createServer(async (request, response) => {
      let pathname = '';
      try {
        pathname = new URL(request.url, 'http://localhost').pathname;
      } catch {
        pathname = '';
      }

      if (request.method !== 'GET') {
        response.setHeader('allow', 'GET');
        sendJson(response, 405, {
          error: { code: 'METHOD_NOT_ALLOWED', message: 'Only GET is supported.' },
        });
        return;
      }

      if (pathname === '/health') {
        sendJson(response, 200, {
          status: 'ok',
          role: 'worker',
          workerId: WORKER_ID,
          timestamp: new Date().toISOString(),
        });
        return;
      }

      if (pathname === '/ready') {
        const timestamp = new Date().toISOString();
        if (shuttingDown || !retryScheduler || !retryScheduler.isStarted()) {
          sendJson(response, 503, {
            status: 'not_ready',
            role: 'worker',
            workerId: WORKER_ID,
            database: isDatabaseConnected() ? 'connected' : 'disconnected',
            timestamp,
          });
          return;
        }
        if (!isDatabaseConnected()) {
          sendJson(response, 503, {
            status: 'not_ready',
            role: 'worker',
            workerId: WORKER_ID,
            database: 'disconnected',
            timestamp,
          });
          return;
        }
        try {
          const { connection } = getDatabase();
          await connection.db.admin().command({ ping: 1 });
          sendJson(response, 200, {
            status: 'ready',
            role: 'worker',
            workerId: WORKER_ID,
            database: 'connected',
            concurrency: retryScheduler.settings.concurrency,
            timestamp,
          });
        } catch {
          sendJson(response, 503, {
            status: 'not_ready',
            role: 'worker',
            workerId: WORKER_ID,
            database: 'unavailable',
            timestamp,
          });
        }
        return;
      }

      sendJson(response, 404, {
        error: { code: 'NOT_FOUND', message: 'The requested route does not exist.' },
      });
    });

    workerHealthServer.once('error', reject);
    workerHealthServer.listen(env.WORKER_HEALTH_PORT, env.WORKER_HEALTH_HOST, () => {
      workerHealthServer.off('error', reject);
      workerHealthServer.on('error', (error) => {
        logger.error(
          {
            role: SERVICE_ROLE,
            workerId: WORKER_ID,
            errorName: error?.name,
          },
          'Worker health server error',
        );
      });
      resolve();
    });
  });
}

async function start() {
  await connectDatabase();
  runtimeMetrics = startRuntimeMetrics({
    connection: getDatabase().connection,
    outputPath: env.LOAD_TEST_METRICS_FILE,
    logger,
  });

  if (IS_API_ROLE) {
    app = createApp({
      executionConfig: { autoDriveRetries: env.EXECUTION_AUTO_DRIVE_RETRIES },
    });

    // Startup recovery belongs to the API role because synchronous executions
    // run inside the API process. Workers must not mark live API executions as
    // interrupted. Until durable execution leases exist, keep one API replica.
    try {
      const recovered = await recoverInterruptedExecutionsForAllTenants(getDatabase().models, {
        logger,
        tracePublisher: app.locals.tracePublisher,
      });
      if (recovered.length > 0) {
        logger.warn(
          {
            recoveredExecutions: recovered.length,
            failedRecoveries: recovered.filter((item) => item.status === 'RECOVERY_FAILED').length,
          },
          'Recovered interrupted executions',
        );
      }
    } catch (error) {
      logger.error(
        {
          errorName: error?.name,
          errorMessage: redactSensitiveText(error?.message),
        },
        'Interrupted execution recovery failed',
      );
    }

    server = await new Promise((resolve, reject) => {
      const instance = app.listen(env.PORT, () => resolve(instance));
      instance.once('error', reject);
    });

    traceGateway = await attachExecutionTraceGateway({
      server,
      ticketService: app.locals.traceTicketService,
      tracePublisher: app.locals.tracePublisher,
      getExecutionService: app.locals.getExecutionService,
      logger,
      config: app.locals.traceConfig,
    });

    if (SERVICE_ROLE === 'all') {
      retryScheduler = createRetryScheduler({
        models: getDatabase().models,
        getExecutionService: app.locals.getExecutionService,
        logger,
        config: createRetrySchedulerConfig(),
      });
      retryScheduler.start();
      scheduleScheduler = createScheduleScheduler({
        models: getDatabase().models,
        getExecutionService: app.locals.getExecutionService,
        logger,
        config: { pollIntervalMs: env.SCHEDULE_SCHEDULER_POLL_INTERVAL_MS },
      });
      scheduleScheduler.start();
    }

    logger.info(
      {
        role: SERVICE_ROLE,
        port: env.PORT,
        environment: env.NODE_ENV,
        database: env.MONGODB_DB_NAME,
        webSocketPath: traceGateway.path,
        retrySchedulerEnabled: SERVICE_ROLE === 'all',
        retryConcurrency: SERVICE_ROLE === 'all' ? retryScheduler.settings.concurrency : null,
        retryPollIntervalMs: env.RETRY_SCHEDULER_POLL_INTERVAL_MS,
        scheduleSchedulerEnabled: SERVICE_ROLE === 'all',
        schedulePollIntervalMs: env.SCHEDULE_SCHEDULER_POLL_INTERVAL_MS,
      },
      'API server is listening',
    );
    return;
  }

  // Worker role: durable retry/DLQ scheduling only. No HTTP API, WebSocket
  // gateway, or startup recovery. Live trace events are not bridged to API
  // WebSocket subscribers because the trace hub is in-memory per process.
  const tracePublisher = createTracePublisher({ logger });
  let workerExecutionService = null;
  const getExecutionService = () => {
    if (!workerExecutionService) {
      workerExecutionService = createExecutionServiceForModels(getDatabase().models, {
        logger,
        tracePublisher,
        envConfig: { autoDriveRetries: env.EXECUTION_AUTO_DRIVE_RETRIES },
      });
    }
    return workerExecutionService;
  };

  retryScheduler = createRetryScheduler({
    models: getDatabase().models,
    getExecutionService,
    logger,
    config: createRetrySchedulerConfig(),
  });
  await startWorkerHealthServer();
  retryScheduler.start();
  scheduleScheduler = createScheduleScheduler({
    models: getDatabase().models,
    getExecutionService,
    logger,
    config: { pollIntervalMs: env.SCHEDULE_SCHEDULER_POLL_INTERVAL_MS },
  });
  scheduleScheduler.start();

  logger.info(
    {
      role: SERVICE_ROLE,
      workerId: WORKER_ID,
      environment: env.NODE_ENV,
      database: env.MONGODB_DB_NAME,
      retryConcurrency: retryScheduler.settings.concurrency,
      retryPollIntervalMs: env.RETRY_SCHEDULER_POLL_INTERVAL_MS,
      retryBatchSize: env.RETRY_SCHEDULER_BATCH_SIZE,
      schedulePollIntervalMs: env.SCHEDULE_SCHEDULER_POLL_INTERVAL_MS,
      healthHost: env.WORKER_HEALTH_HOST,
      healthPort: env.WORKER_HEALTH_PORT,
    },
    'Retry worker is running',
  );
}

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info(
    {
      signal,
      role: SERVICE_ROLE,
      ...(IS_WORKER_ROLE ? { workerId: WORKER_ID } : {}),
    },
    IS_WORKER_ROLE ? 'Stopping retry worker' : 'Stopping API server',
  );

  let exitCode = 0;
  const forceTimer = setTimeout(() => {
    logger.warn('Shutdown timeout reached. Closing remaining connections.');
    server?.closeAllConnections?.();
    workerHealthServer?.closeAllConnections?.();
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref?.();

  try {
    if (scheduleScheduler) {
      await scheduleScheduler.stop();
      scheduleScheduler = null;
    }
    if (retryScheduler) {
      await retryScheduler.stop();
      retryScheduler = null;
    }
    if (workerHealthServer) {
      await new Promise((resolve) => {
        workerHealthServer.close(() => resolve());
        workerHealthServer.closeIdleConnections?.();
      });
      workerHealthServer = null;
    }
    if (traceGateway) {
      await traceGateway.close();
      traceGateway = null;
    }
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
      });
      server = null;
    }
    if (runtimeMetrics) {
      runtimeMetrics.stop();
      runtimeMetrics = null;
    }
    await disconnectDatabase();
  } catch (error) {
    exitCode = 1;
    logger.error(
      {
        errorName: error?.name,
        errorMessage: redactSensitiveText(error?.message),
      },
      IS_WORKER_ROLE ? 'Retry worker did not stop cleanly' : 'API server did not stop cleanly',
    );
  } finally {
    clearTimeout(forceTimer);
    process.exit(exitCode);
  }
}

function handleShutdown(signal) {
  shutdown(signal).catch((error) => {
    logger.error(
      {
        errorName: error.name,
        errorMessage: redactSensitiveText(error.message),
      },
      IS_WORKER_ROLE ? 'Retry worker shutdown failed' : 'API server shutdown failed',
    );
    process.exit(1);
  });
}

process.once('SIGINT', () => handleShutdown('SIGINT'));
process.once('SIGTERM', () => handleShutdown('SIGTERM'));

start().catch((error) => {
  logger.error(
    {
      role: SERVICE_ROLE,
      errorName: error.name,
      errorMessage: redactSensitiveText(error.message),
    },
    'Service failed to start',
  );
  process.exit(1);
});
