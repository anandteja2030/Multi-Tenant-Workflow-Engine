import { Router } from 'express';
import { requireScope } from '../../middleware/auth.middleware.js';

/**
 * Execution routes. Every route runs behind authentication, verified tenant
 * context, and the tenant rate limit, then checks the execution scope.
 */
export function createExecutionRouter({ controller }) {
  if (!controller) {
    throw new TypeError('An execution controller is required.');
  }

  const router = Router();

  router.get('/', requireScope('executions:read'), controller.list);
  router.post('/', requireScope('executions:write'), controller.start);
  router.get('/:executionId', requireScope('executions:read'), controller.get);
  router.get('/:executionId/nodes', requireScope('executions:read'), controller.nodes);
  router.get('/:executionId/history', requireScope('executions:read'), controller.history);
  router.get('/:executionId/saga', requireScope('executions:read'), controller.saga);
  router.post('/:executionId/trace-ticket', requireScope('executions:read'), controller.traceTicket);
  router.post('/:executionId/cancel', requireScope('executions:write'), controller.cancel);

  return router;
}
