import { rateLimit } from 'express-rate-limit';
import { env } from '../config/env.js';
import { MissingTenantContextError } from '../shared/errors/index.js';

const RATE_LIMITED_MESSAGE = 'Too many requests. Try again later.';

export function rateLimitHandler(request, response, _next, options) {
  const resetTime = request.rateLimit?.resetTime;
  const retryAfterSeconds =
    resetTime instanceof Date
      ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
      : Math.max(1, Math.ceil((options?.windowMs ?? 60_000) / 1000));

  response.setHeader('Retry-After', String(retryAfterSeconds));
  response.status(options?.statusCode ?? 429).json({
    error: {
      code: 'RATE_LIMITED',
      message: RATE_LIMITED_MESSAGE,
    },
  });
}

function buildLimiter({ windowMs, limit, keyGenerator }) {
  const options = {
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: rateLimitHandler,
  };

  if (keyGenerator) {
    options.keyGenerator = keyGenerator;
  }

  return rateLimit(options);
}

/**
 * In-memory rate limiters for one API process. No Redis and no shared store.
 *
 * - ip: runs before authentication to reduce key guessing and basic abuse.
 * - tenant: runs after authentication and is keyed by the verified tenant ID
 *   and key ID, never by unverified request text.
 */
export function createRateLimiters({ ip = {}, tenant = {} } = {}) {
  const ipLimiter = buildLimiter({
    windowMs: ip.windowMs ?? env.RATE_LIMIT_IP_WINDOW_MS,
    limit: ip.limit ?? env.RATE_LIMIT_IP_MAX,
  });

  const tenantLimiter = buildLimiter({
    windowMs: tenant.windowMs ?? env.RATE_LIMIT_TENANT_WINDOW_MS,
    limit: tenant.limit ?? env.RATE_LIMIT_TENANT_MAX,
    keyGenerator: (request) => {
      const tenantId = request.auth?.tenantId;
      const keyId = request.auth?.keyId;

      if (typeof tenantId !== 'string' || typeof keyId !== 'string') {
        throw new MissingTenantContextError();
      }

      return `${tenantId}:${keyId}`;
    },
  });

  return Object.freeze({ ip: ipLimiter, tenant: tenantLimiter });
}
