import { Router } from 'express';
import { requireScope } from '../../middleware/auth.middleware.js';

/**
 * Dead-letter APIs. Every route runs behind authentication, verified tenant
 * context, and the tenant rate limit, then checks the DLQ scope.
 */
export function createDeadLetterRouter({ controller }) {
  if (!controller) {
    throw new TypeError('A dead-letter controller is required.');
  }

  const router = Router();

  router.get('/', requireScope('dlq:read'), controller.list);
  router.get('/:dlqId', requireScope('dlq:read'), controller.get);
  router.get('/:dlqId/attempts', requireScope('dlq:read'), controller.attempts);
  router.post('/:dlqId/replay', requireScope('dlq:write'), controller.replay);
  router.post('/:dlqId/resolve', requireScope('dlq:write'), controller.resolve);

  return router;
}
