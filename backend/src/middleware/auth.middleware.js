import { logger } from '../config/logger.js';
import { createVerifiedTenantContext, requireTenantContext } from '../db/tenant-context.js';
import { parseApiKey } from '../modules/identity/api-key.crypto.js';
import { AUTH_FAILURE_MESSAGE } from '../modules/identity/identity.constants.js';
import {
  ForbiddenError,
  MissingTenantContextError,
  TenantIsolationError,
  UnauthorizedError,
} from '../shared/errors/index.js';

const BEARER_PATTERN = /^Bearer[ \t]+([^\s]+)$/i;

/**
 * Extracts the raw API key from an Authorization: Bearer header. Any other
 * scheme, empty token, or multi-value header is rejected.
 */
export function extractBearerToken(authorizationHeader) {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }

  const header = authorizationHeader.trim();

  if (header.length === 0 || header.length > 600) {
    return null;
  }

  const match = BEARER_PATTERN.exec(header);

  return match ? match[1] : null;
}

/**
 * Authentication middleware.
 *
 * Verifies the bearer API key, then creates the trusted tenant context with
 * createVerifiedTenantContext(). Only a verified tenant ID can create that
 * context. All authentication failures return the same generic 401 response.
 */
export function createAuthenticationMiddleware({ getApiKeyService }) {
  if (typeof getApiKeyService !== 'function') {
    throw new TypeError('An API key service provider is required.');
  }

  return async function authenticate(request, _response, next) {
    try {
      const token = extractBearerToken(request.headers.authorization);

      if (!token || !parseApiKey(token)) {
        throw new UnauthorizedError(AUTH_FAILURE_MESSAGE);
      }

      const service = getApiKeyService();
      const verified = await service.verifyBearerToken(token);
      const tenantContext = createVerifiedTenantContext(verified.tenantId);

      // Defensive check: the context came from the trusted factory.
      requireTenantContext(tenantContext);

      request.auth = Object.freeze({
        keyId: verified.keyId,
        tenantId: verified.tenantId,
        role: verified.role,
        permissions: Object.freeze([...(verified.permissions ?? [])]),
        scopes: Object.freeze([...verified.scopes]),
      });
      request.tenant = Object.freeze({ id: verified.tenantId });
      request.tenantContext = tenantContext;

      try {
        await service.recordUsage(verified.keyId, verified.tenantId);
      } catch (error) {
        // A last-used timestamp failure must not change an authenticated
        // request. Log only safe fields, never the key.
        logger.warn(
          {
            requestId: request.id,
            tenantId: verified.tenantId,
            keyId: verified.keyId,
            errorName: error?.name,
          },
          'Could not update API key lastUsedAt',
        );
      }

      next();
    } catch (error) {
      next(error);
    }
  };
}

/**
 * Rejects a supplied X-Tenant-Id header, body tenantId, or query tenantId
 * that does not match the verified API-key tenant. The verified tenant is
 * never taken from these values.
 */
export function enforceVerifiedTenantContext(request, _response, next) {
  const verifiedTenantId = request.auth?.tenantId;

  if (typeof verifiedTenantId !== 'string' || verifiedTenantId.length === 0) {
    next(new MissingTenantContextError());
    return;
  }

  const suppliedValues = [];

  if (Object.prototype.hasOwnProperty.call(request.headers, 'x-tenant-id')) {
    suppliedValues.push(request.headers['x-tenant-id']);
  }

  if (
    request.body &&
    typeof request.body === 'object' &&
    !Array.isArray(request.body) &&
    Object.prototype.hasOwnProperty.call(request.body, 'tenantId')
  ) {
    suppliedValues.push(request.body.tenantId);
  }

  if (
    request.query &&
    typeof request.query === 'object' &&
    Object.prototype.hasOwnProperty.call(request.query, 'tenantId')
  ) {
    suppliedValues.push(request.query.tenantId);
  }

  for (const supplied of suppliedValues) {
    const normalized = typeof supplied === 'string' ? supplied.trim().toLowerCase() : null;

    if (normalized !== verifiedTenantId) {
      next(new TenantIsolationError());
      return;
    }
  }

  next();
}

/**
 * Scope authorization. Runs after authentication and tenant rate limiting.
 */
export function requireScope(requiredScope) {
  if (typeof requiredScope !== 'string' || requiredScope.length === 0) {
    throw new TypeError('A required scope is needed.');
  }

  return function scopeMiddleware(request, _response, next) {
    const scopes = request.auth?.scopes;

    if (!Array.isArray(scopes) || !scopes.includes(requiredScope)) {
      next(new ForbiddenError());
      return;
    }

    next();
  };
}

/**
 * Permission authorization. Permissions are computed on the server from the
 * verified API-key role, never from a client header, query value, or body.
 */
export function requirePermission(requiredPermission) {
  if (typeof requiredPermission !== 'string' || requiredPermission.length === 0) {
    throw new TypeError('A required permission is needed.');
  }

  return function permissionMiddleware(request, _response, next) {
    const permissions = request.auth?.permissions;

    if (!Array.isArray(permissions) || !permissions.includes(requiredPermission)) {
      next(new ForbiddenError());
      return;
    }

    next();
  };
}
