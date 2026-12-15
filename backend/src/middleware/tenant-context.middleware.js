import { requireTenantContext } from '../db/tenant-context.js';
import { UnauthorizedError } from '../shared/errors/index.js';

/**
 * Builds the tenant-context middleware.
 *
 * `resolveTenantContext(request)` must return a context object created by
 * createVerifiedTenantContext() after a real authentication check. Task 3
 * supplies the API-key resolver. The default resolver in app.js rejects every
 * request until then. Routes never read a tenant ID from headers, query
 * strings, or body fields.
 */
export function createTenantContextMiddleware(resolveTenantContext) {
  return async function tenantContextMiddleware(request, _response, next) {
    try {
      if (typeof resolveTenantContext !== 'function') {
        throw new UnauthorizedError('Authentication is required for this route.');
      }

      const context = await resolveTenantContext(request);
      requireTenantContext(context);
      request.tenantContext = context;
      next();
    } catch (error) {
      next(error);
    }
  };
}
