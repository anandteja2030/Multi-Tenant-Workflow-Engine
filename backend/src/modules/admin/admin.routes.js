import { Router } from 'express';
import { requirePermission } from '../../middleware/auth.middleware.js';
import { PERMISSIONS } from './rbac.js';

/**
 * Administrative analytics routes. Authentication, verified tenant context,
 * and the tenant rate limit run before this router. Every analytics route also
 * checks a server-derived permission. The client never supplies a role.
 */
export function createAdminRouter({ controller }) {
  if (!controller) {
    throw new TypeError('An admin controller is required.');
  }

  const router = Router();

  router.get('/me', controller.me);
  router.get(
    '/dashboard/overview',
    requirePermission(PERMISSIONS.ANALYTICS_TENANT_READ),
    controller.tenantOverview,
  );
  router.get(
    '/dashboard/failures',
    requirePermission(PERMISSIONS.ANALYTICS_TENANT_READ),
    controller.tenantFailures,
  );
  router.get(
    '/platform/overview',
    requirePermission(PERMISSIONS.ANALYTICS_PLATFORM_READ),
    controller.platformOverview,
  );
  router.get(
    '/platform/tenants',
    requirePermission(PERMISSIONS.ANALYTICS_PLATFORM_READ),
    controller.platformTenants,
  );

  return router;
}
