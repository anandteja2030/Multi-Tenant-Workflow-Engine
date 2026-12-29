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
  router.delete('/:workflowId', requireScope('workflows:write'), controller.remove);
  router.put('/:workflowId/draft', requireScope('workflows:write'), controller.saveDraft);
  router.post('/:workflowId/publish', requireScope('workflows:write'), controller.publish);
  router.get('/:workflowId/versions', requireScope('workflows:read'), controller.listVersions);
  router.get('/:workflowId/versions/:version', requireScope('workflows:read'), controller.getVersion);
  router.post(
    '/:workflowId/webhook-token/rotate',
    requireScope('workflows:write'),
    controller.rotateWebhookToken,
  );

  return router;
}
