import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger, redactSensitiveText } from './config/logger.js';
import { connectDatabase, disconnectDatabase, getDatabase } from './db/connection.js';
import { startRuntimeMetrics } from './observability/runtime-metrics.js';
import { recoverInterruptedExecutionsForAllTenants } from './modules/execution/recovery.js';
import { attachExecutionTraceGateway } from './modules/tracing/trace.gateway.js';
import { createRetryScheduler } from './modules/reliability/retry.scheduler.js';

if (!env.API_KEY_PEPPER) {
  logger.error(
    'API_KEY_PEPPER is required to start the API server. Set it to at least 32 characters.',
  );
  process.exit(1);
}

if (!env.MONGODB_URI) {
  logger.error('MONGODB_URI is required to start the API server.');
  process.exit(1);
}

const SHUTDOWN_TIMEOUT_MS = 10_000;
const app = createApp({
  executionConfig: { autoDriveRetries: env.EXECUTION_AUTO_DRIVE_RETRIES },
});
let server = null;
let traceGateway = null;
let retryScheduler = null;
let runtimeMetrics = null;
let shuttingDown = false;

async function start() {
  await connectDatabase();
  runtimeMetrics = startRuntimeMetrics({
    connection: getDatabase().connection,
    outputPath: env.LOAD_TEST_METRICS_FILE,
    logger,
  });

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

  retryScheduler = createRetryScheduler({
    models: getDatabase().models,
    getExecutionService: app.locals.getExecutionService,
    logger,
    config: {
      pollIntervalMs: env.RETRY_SCHEDULER_POLL_INTERVAL_MS,
      batchSize: env.RETRY_SCHEDULER_BATCH_SIZE,
      claimTtlMs: env.RETRY_CLAIM_TTL_MS,
    },
  });
  retryScheduler.start();

  logger.info(
    {
      port: env.PORT,
      environment: env.NODE_ENV,
      database: env.MONGODB_DB_NAME,
      webSocketPath: traceGateway.path,
      retryPollIntervalMs: env.RETRY_SCHEDULER_POLL_INTERVAL_MS,
    },
    'API server is listening',
  );
}

async function shutdown(signal) {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  logger.info({ signal }, 'Stopping API server');

  let exitCode = 0;
  const forceTimer = setTimeout(() => {
    logger.warn('Shutdown timeout reached. Closing remaining connections.');
    server?.closeAllConnections?.();
  }, SHUTDOWN_TIMEOUT_MS);
  forceTimer.unref?.();

  try {
    if (retryScheduler) {
      await retryScheduler.stop();
      retryScheduler = null;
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
      'API server did not stop cleanly',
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
      'API server shutdown failed',
    );
    process.exit(1);
  });
}

process.once('SIGINT', () => handleShutdown('SIGINT'));
process.once('SIGTERM', () => handleShutdown('SIGTERM'));

start().catch((error) => {
  logger.error(
    {
      errorName: error.name,
      errorMessage: redactSensitiveText(error.message),
    },
    'API server failed to start',
  );
  process.exit(1);
});
