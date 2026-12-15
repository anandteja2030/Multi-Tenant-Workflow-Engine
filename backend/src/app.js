import { randomUUID } from 'node:crypto';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { getDatabase } from './db/connection.js';
import {
  createAuthenticationMiddleware,
  enforceVerifiedTenantContext,
} from './middleware/auth.middleware.js';
import { createRateLimiters } from './middleware/rate-limit.middleware.js';
import { createApiKeyController } from './modules/identity/api-key.controller.js';
import { createApiKeyRepository } from './modules/identity/api-key.repository.js';
import { createApiKeyRouter } from './modules/identity/api-key.routes.js';
import { createApiKeyService } from './modules/identity/api-key.service.js';
import { createTenantRepository } from './modules/tenants/tenant.repository.js';
import { createWorkflowController } from './modules/workflows/workflow.controller.js';
import { createWorkflowRepository } from './modules/workflows/workflow.repository.js';
import { createWorkflowRouter } from './modules/workflows/workflow.routes.js';
import { createWorkflowService } from './modules/workflows/workflow.service.js';
import healthRouter from './routes/health.routes.js';
import { AppError } from './shared/errors/index.js';

export function createApp({ apiKeyConfig, rateLimitConfig } = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  // Request ID for logs and responses. Never trust a client-supplied ID.
  app.use((request, response, next) => {
    request.id = randomUUID();
    response.setHeader('X-Request-Id', request.id);
    next();
  });

  app.use(helmet());
  app.use(cors({ origin: env.CLIENT_ORIGIN }));
  app.use(express.json({ limit: '256kb' }));

  app.use('/api/v1/health', healthRouter);

  // IP rate limit before authentication on all other API routes.
  const rateLimiters = createRateLimiters(rateLimitConfig);
  app.use('/api/v1', rateLimiters.ip);

  const pepper = apiKeyConfig?.pepper ?? env.API_KEY_PEPPER;
  const pepperVersion = apiKeyConfig?.pepperVersion ?? env.API_KEY_PEPPER_VERSION;
  let identityService = null;

  const getIdentityService = () => {
    if (!identityService) {
      const { models } = getDatabase();
      identityService = createApiKeyService({
        repository: createApiKeyRepository(models),
        tenantRepository: createTenantRepository(models),
        pepper,
        pepperVersion,
      });
    }

    return identityService;
  };

  const authentication = createAuthenticationMiddleware({ getApiKeyService: getIdentityService });
  const protectedMiddleware = [authentication, enforceVerifiedTenantContext, rateLimiters.tenant];

  const workflowController = createWorkflowController({
    getService: () =>
      createWorkflowService({
        repository: createWorkflowRepository(getDatabase().models),
      }),
  });

  app.use(
    '/api/v1/workflows',
    ...protectedMiddleware,
    createWorkflowRouter({ controller: workflowController }),
  );

  const identityController = createApiKeyController({ getService: getIdentityService });

  app.use(
    '/api/v1/api-keys',
    ...protectedMiddleware,
    createApiKeyRouter({ controller: identityController }),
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
  app.use((error, request, response, _next) => {
    const isTypedError = error instanceof AppError;
    const status =
      Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
        ? error.status
        : 500;

    if (status >= 500) {
      // Log safe request context only. Never log headers, raw API keys, or
      // full request payloads.
      logger.error(
        {
          requestId: request.id,
          tenantId: request.auth?.tenantId,
          keyId: request.auth?.keyId,
          method: request.method,
          path: request.path,
          status,
          errorName: error?.name,
          errorMessage: error?.message,
        },
        'Unhandled request error',
      );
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
