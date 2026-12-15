import { Router } from 'express';
import { requireScope } from '../../middleware/auth.middleware.js';

/**
 * Workflow routes. Every route runs behind API-key authentication, verified
 * tenant context, and the tenant rate limit. Routes also require the matching
 * API-key scope.
 */
export function createWorkflowRouter({ controller }) {
  if (!controller) {
    throw new TypeError('A workflow controller is required.');
  }

  const router = Router();

  router.get('/', requireScope('workflows:read'), controller.list);
  router.post('/', requireScope('workflows:write'), controller.create);
  router.get('/:workflowId', requireScope('workflows:read'), controller.get);
  router.put('/:workflowId/draft', requireScope('workflows:write'), controller.saveDraft);

  return router;
}
