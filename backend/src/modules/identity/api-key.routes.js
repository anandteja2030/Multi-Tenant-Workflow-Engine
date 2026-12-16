import { Router } from 'express';
import { requireScope } from '../../middleware/auth.middleware.js';

/**
 * API-key management routes. Every route runs behind authentication, verified
 * tenant context, and the tenant rate limit. Keys are always created, listed,
 * and revoked inside the authenticated tenant only.
 */
export function createApiKeyRouter({ controller }) {
  if (!controller) {
    throw new TypeError('An API key controller is required.');
  }

  const router = Router();

  router.get('/', requireScope('keys:read'), controller.list);
  router.post('/', requireScope('keys:write'), controller.create);
  router.get('/:keyId', requireScope('keys:read'), controller.get);
  router.post('/:keyId/rotate', requireScope('keys:write'), controller.rotate);
  router.post('/:keyId/revoke', requireScope('keys:write'), controller.revoke);

  return router;
}
