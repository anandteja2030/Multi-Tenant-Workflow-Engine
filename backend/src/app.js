import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import healthRouter from './routes/health.routes.js';
import { AppError } from './shared/errors/index.js';

export function createApp() {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '1mb' }));

  app.use('/api/v1/health', healthRouter);

  app.use((_request, response) => {
    response.status(404).json({
      error: {
        code: 'NOT_FOUND',
        message: 'The requested route does not exist.',
      },
    });
  });

  // Express identifies error handlers by their four parameters.
  app.use((error, _request, response, _next) => {
    const isTypedError = error instanceof AppError;
    const status =
      Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
        ? error.status
        : 500;

    if (status >= 500) {
      logger.error({ error }, 'Unhandled request error');
    }

    const exposeMessage = status < 500 || env.NODE_ENV !== 'production';
    const payload = {
      code: isTypedError ? error.code : status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'REQUEST_ERROR',
      message: exposeMessage ? error.message : 'An unexpected error occurred.',
    };

    if (isTypedError && error.details.length > 0) {
      payload.details = error.details;
    }

    response.status(status).json({ error: payload });
  });

  return app;
}
