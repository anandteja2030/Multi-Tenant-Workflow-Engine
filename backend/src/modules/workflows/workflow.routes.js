import { Router } from 'express';

/**
 * Workflow routes. Every route runs behind the tenant-context middleware,
 * which accepts only a verified context created by the trusted tenant context
 * factory. API-key authentication plugs into that middleware in Task 3.
 */
export function createWorkflowRouter({ controller }) {
  if (!controller) {
    throw new TypeError('A workflow controller is required.');
  }

  const router = Router();

  router.get('/', controller.list);
  router.post('/', controller.create);
  router.get('/:workflowId', controller.get);
  router.put('/:workflowId/draft', controller.saveDraft);

  return router;
}
