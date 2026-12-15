import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';

if (!env.API_KEY_PEPPER) {
  logger.error(
    'API_KEY_PEPPER is required to start the API server. Set it to at least 32 characters.',
  );
  process.exit(1);
}

const app = createApp();
let server = null;

async function start() {
  await connectDatabase();

  server = app.listen(env.PORT, () => {
    logger.info(
      { port: env.PORT, environment: env.NODE_ENV, database: env.MONGODB_DB_NAME },
      'API server is listening',
    );
  });
}

async function shutdown(signal) {
  logger.info({ signal }, 'Stopping API server');

  if (server) {
    await new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
    });
  }

  await disconnectDatabase();
  process.exit(0);
}

function handleShutdown(signal) {
  shutdown(signal).catch((error) => {
    logger.error(
      { errorName: error.name, errorMessage: error.message },
      'API server did not stop cleanly',
    );
    process.exit(1);
  });
}

process.once('SIGINT', () => handleShutdown('SIGINT'));
process.once('SIGTERM', () => handleShutdown('SIGTERM'));

start().catch((error) => {
  logger.error(
    { errorName: error.name, errorMessage: error.message },
    'API server failed to start',
  );
  process.exit(1);
});
