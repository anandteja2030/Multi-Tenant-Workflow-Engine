import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger, redactSensitiveText } from './config/logger.js';
import { connectDatabase, disconnectDatabase, getDatabase } from './db/connection.js';
import { recoverInterruptedExecutionsForAllTenants } from './modules/execution/recovery.js';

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
const app = createApp();
let server = null;
let shuttingDown = false;

async function start() {
  await connectDatabase();

  try {
    const recovered = await recoverInterruptedExecutionsForAllTenants(getDatabase().models, {
      logger,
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

  server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, environment: env.NODE_ENV, database: env.MONGODB_DB_NAME },
      'API server is listening',
    );
  });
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
    if (server) {
      await new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeIdleConnections?.();
      });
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
