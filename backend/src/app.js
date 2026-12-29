import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger, redactSensitiveText } from './config/logger.js';
import { getDatabase } from './db/connection.js';
import {
  createAuthenticationMiddleware,
  enforceVerifiedTenantContext,
} from './middleware/auth.middleware.js';
import { createRateLimiters } from './middleware/rate-limit.middleware.js';
import { createExecutionController } from './modules/execution/execution.controller.js';
import { createExecutionRouter } from './modules/execution/execution.routes.js';
import { createExecutionServiceForModels } from './modules/execution/execution.service.js';
import { createApiKeyController } from './modules/identity/api-key.controller.js';
import { createApiKeyRepository } from './modules/identity/api-key.repository.js';
import { createApiKeyRouter } from './modules/identity/api-key.routes.js';
import { createApiKeyService } from './modules/identity/api-key.service.js';
import { createTenantRepository } from './modules/tenants/tenant.repository.js';
import { createWorkflowController } from './modules/workflows/workflow.controller.js';
import { createWorkflowRepository } from './modules/workflows/workflow.repository.js';
import { createWorkflowRouter } from './modules/workflows/workflow.routes.js';
import { createWorkflowService } from './modules/workflows/workflow.service.js';
import { createWorkflowVersionRepository } from './modules/workflows/workflow-version.repository.js';
import { createWorkflowWebhookController } from './modules/workflows/workflow-webhook.controller.js';
import { createTracePublisher } from './modules/tracing/trace.publisher.js';
import { createTraceTicketService } from './modules/tracing/trace.ticket.service.js';
import { createDeadLetterController } from './modules/reliability/dead-letter.controller.js';
import { createDeadLetterRepository } from './modules/reliability/dead-letter.repository.js';
import { createDeadLetterRouter } from './modules/reliability/dead-letter.routes.js';
import { createDeadLetterService } from './modules/reliability/dead-letter.service.js';
import { createAdminController } from './modules/admin/admin.controller.js';
import { createAdminRouter } from './modules/admin/admin.routes.js';
import { createAdminService } from './modules/admin/admin.service.js';
import { createAnalyticsRepository } from './modules/admin/analytics.repository.js';
import { createDocsRouter } from './routes/docs.routes.js';
import { livenessHandler, readinessHandler } from './routes/health.routes.js';
import { AppError } from './shared/errors/index.js';

const currentDir = dirname(fileURLToPath(import.meta.url));
const frontendDistPath = resolve(currentDir, '../../frontend/dist');

// Webhook secrets are part of the URL path. Never write them to logs.
function sanitizeLogPath(path) {
  if (typeof path !== 'string') return '';
  return path.replace(/^\/api\/v1\/webhooks\/[^/]+/, '/api/v1/webhooks/[redacted]');
}

export function createApp({
  apiKeyConfig,
  rateLimitConfig,
  traceConfig = {},
  executionConfig = {},
} = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.set('trust proxy', env.TRUST_PROXY_HOPS);

  // Request ID for logs and responses. Never trust a client-supplied ID.
  app.use((request, response, next) => {
    request.id = randomUUID();
    response.setHeader('X-Request-Id', request.id);

    const startedAt = process.hrtime.bigint();
    // Capture the path before router matching. Split off the query string so
    // query values never reach the logs.
    const logPath = (request.originalUrl ?? request.path ?? '').split('?')[0];
    response.on('finish', () => {
      // Log request metadata only. Never log authorization headers, query
      // strings, raw keys, or request/response bodies.
      logger.info(
        {
          requestId: request.id,
          tenantId: request.auth?.tenantId,
          keyId: request.auth?.keyId,
          method: request.method,
          path: sanitizeLogPath(logPath),
          status: response.statusCode,
          durationMs: Number(process.hrtime.bigint() - startedAt) / 1e6,
        },
        'HTTP request completed',
      );
    });

    next();
  });

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          // Inline script is needed only for the public Swagger UI page.
          scriptSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
          styleSrc: ["'self'", "'unsafe-inline'", 'https://cdn.jsdelivr.net'],
          imgSrc: ["'self'", 'data:', 'https://cdn.jsdelivr.net'],
          fontSrc: ["'self'", 'https://cdn.jsdelivr.net'],
          connectSrc: ["'self'"],
          objectSrc: ["'none'"],
          baseUri: ["'self'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );
  app.use(
    cors({
      origin: env.CLIENT_ORIGIN,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type'],
      maxAge: 600,
    }),
  );
  app.use(express.json({ limit: '256kb' }));

  // Health and readiness are public and not rate-limited. API documentation
  // is public outside production and disabled in production unless explicitly
  // enabled with API_DOCS_ENABLED=true.
  app.get('/api/v1/health', livenessHandler);
  app.get('/api/v1/ready', readinessHandler);
  const docsEnabled = env.API_DOCS_ENABLED ?? env.NODE_ENV !== 'production';
  if (docsEnabled) {
    app.use('/api/v1', createDocsRouter());
  }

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

  const getWorkflowService = () => {
    const { models } = getDatabase();
    return createWorkflowService({
      repository: createWorkflowRepository(models),
      versionRepository: createWorkflowVersionRepository(models),
    });
  };
  const workflowController = createWorkflowController({ getService: getWorkflowService });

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

  const tracePublisher = createTracePublisher({ logger });
  const traceTicketService = createTraceTicketService({
    ttlMs: traceConfig.ticketTtlMs ?? env.WS_TRACE_TICKET_TTL_MS,
  });

  let executionService = null;
  const getExecutionService = () => {
    if (!executionService) {
      executionService = createExecutionServiceForModels(getDatabase().models, {
        logger,
        tracePublisher,
        envConfig: executionConfig,
      });
    }
    return executionService;
  };
  const executionController = createExecutionController({
    getService: getExecutionService,
    getTicketService: () => traceTicketService,
  });

  app.use(
    '/api/v1/executions',
    ...protectedMiddleware,
    createExecutionRouter({ controller: executionController }),
  );

  const getDeadLetterService = () =>
    createDeadLetterService({
      deadLetterRepository: createDeadLetterRepository(getDatabase().models),
      executionService: getExecutionService(),
      tracePublisher,
    });
  const deadLetterController = createDeadLetterController({
    getService: getDeadLetterService,
  });

  app.use(
    '/api/v1/dlq',
    ...protectedMiddleware,
    createDeadLetterRouter({ controller: deadLetterController }),
  );

  const getAdminService = () => {
    const { models } = getDatabase();
    return createAdminService({
      analyticsRepository: createAnalyticsRepository(models),
      tenantRepository: createTenantRepository(models),
    });
  };
  const adminController = createAdminController({ getService: getAdminService });

  app.use(
    '/api/v1/admin',
    ...protectedMiddleware,
    createAdminRouter({ controller: adminController }),
  );

  // Public webhook entry point. It sits behind the IP rate limit but uses the
  // random webhook token in the URL instead of an API key.
  const workflowWebhookController = createWorkflowWebhookController({
    getWorkflowService,
    getExecutionService,
  });
  app.post('/api/v1/webhooks/:token', workflowWebhookController.dispatch);

  app.locals.tracePublisher = tracePublisher;
  app.locals.traceTicketService = traceTicketService;
  app.locals.getExecutionService = getExecutionService;
  app.locals.getDeadLetterService = getDeadLetterService;
  app.locals.getAdminService = getAdminService;
  app.locals.traceConfig = traceConfig;

  // Serve the built React client from the same Express instance when present.
  // API routes never fall back to HTML.
  const indexHtmlPath = resolve(frontendDistPath, 'index.html');
  if (existsSync(indexHtmlPath)) {
    app.use(express.static(frontendDistPath, { index: false }));
    app.get(/^(?!\/api(?:\/|$)).*/, (_request, response) => {
      response.sendFile(indexHtmlPath);
    });
  }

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
    const isBodyParseError = error?.type === 'entity.parse.failed';
    const isPayloadTooLarge = error?.type === 'entity.too.large';
    const status = isBodyParseError
      ? 400
      : isPayloadTooLarge
        ? 413
        : Number.isInteger(error.status) && error.status >= 400 && error.status <= 599
          ? error.status
          : 500;

    if (status >= 500) {
      // Log safe request context only. Never log headers, raw API keys, or
      // full request payloads. Redact secrets from error text as a second guard.
      logger.error(
        {
          requestId: request.id,
          tenantId: request.auth?.tenantId,
          keyId: request.auth?.keyId,
          method: request.method,
          path: sanitizeLogPath((request.originalUrl ?? request.path ?? '').split('?')[0]),
          status,
          errorName: error?.name,
          errorMessage: redactSensitiveText(error?.message),
        },
        'Unhandled request error',
      );
    }

    const exposeMessage = status < 500 || env.NODE_ENV !== 'production';
    let code;
    let message;

    if (isTypedError) {
      code = error.code;
      message = error.message;
    } else if (isPayloadTooLarge) {
      code = 'PAYLOAD_TOO_LARGE';
      message = 'The request body is too large.';
    } else if (isBodyParseError) {
      code = 'INVALID_REQUEST';
      message = 'Malformed JSON request body.';
    } else if (status === 400) {
      code = 'INVALID_REQUEST';
      message = exposeMessage ? redactSensitiveText(error.message) : 'The request is invalid.';
    } else if (status >= 500) {
      code = 'INTERNAL_SERVER_ERROR';
      message = exposeMessage ? redactSensitiveText(error.message) : 'An unexpected error occurred.';
    } else {
      code = 'REQUEST_ERROR';
      message = exposeMessage ? error.message : 'The request failed.';
    }

    const payload = { code, message };

    if (isTypedError && error.details.length > 0) {
      payload.details = error.details;
    }

    response.status(status).json({ error: payload });
  });

  return app;
}
