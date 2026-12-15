import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';

const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info({ port: env.PORT, environment: env.NODE_ENV }, 'API server is listening');
});

function shutdown(signal) {
  logger.info({ signal }, 'Stopping API server');

  server.close((error) => {
    if (error) {
      logger.error({ error }, 'API server did not stop cleanly');
      process.exit(1);
    }

    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
