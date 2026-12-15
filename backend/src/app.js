import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { getDatabase } from './db/connection.js';
import { createTenantContextMiddleware } from './middleware/tenant-context.middleware.js';
import { createWorkflowController } from './modules/workflows/workflow.controller.js';
import { createWorkflowRepository } from './modules/workflows/workflow.repository.js';
import { createWorkflowRouter } from './modules/workflows/workflow.routes.js';
import { createWorkflowService } from './modules/workflows/workflow.service.js';
import healthRouter from './routes/health.routes.js';
import { AppError, UnauthorizedError } from './shared/errors/index.js';

function rejectUnverifiedRequest() {
  throw new UnauthorizedError('API key authentication is required for this route.');
}

export function createApp({ resolveTenantContext = rejectUnverifiedRequest } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '256kb' }));

  app.use('/api/v1/health', healthRouter);

  const tenantContextMiddleware = createTenantContextMiddleware(resolveTenantContext);
  const workflowController = createWorkflowController({
    getService: () =>
      createWorkflowService({
        repository: createWorkflowRepository(getDatabase().models),
      }),
  });

  app.use(
    '/api/v1/workflows',
    tenantContextMiddleware,
    createWorkflowRouter({ controller: workflowController }),
  );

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
    let code;

    if (isTypedError) {
      code = error.code;
    } else if (error?.type === 'entity.too.large') {
      code = 'PAYLOAD_TOO_LARGE';
    } else if (status === 400) {
      code = 'INVALID_REQUEST';
    } else if (status >= 500) {
      code = 'INTERNAL_SERVER_ERROR';
    } else {
      code = 'REQUEST_ERROR';
    }

    const payload = {
      code,
      message: exposeMessage ? error.message : 'An unexpected error occurred.',
    };

    if (isTypedError && error.details.length > 0) {
      payload.details = error.details;
    }

    response.status(status).json({ error: payload });
  });

  return app;
}
