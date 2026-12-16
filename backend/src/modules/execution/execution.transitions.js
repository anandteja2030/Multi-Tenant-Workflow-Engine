import { requireTenantContext } from '../../db/tenant-context.js';

export function createExecutionTransitions({
  executionRepository,
  executionEventRepository,
  logger,
}) {
  return Object.freeze({
    async transition(
      context,
      executionId,
      toState,
      { updates = {}, nodeId = null, reason = null, metadata = {} } = {},
    ) {
      const tenantId = requireTenantContext(context);
      const { previous, execution } = await executionRepository.transition(
        context,
        executionId,
        toState,
        updates,
      );

      await executionEventRepository.create(context, {
        executionId,
        workflowId: execution.workflowId,
        fromState: previous.status,
        toState,
        nodeId,
        reason,
        metadata,
      });

      logger?.info?.(
        {
          tenantId,
          executionId,
          workflowId: String(execution.workflowId),
          fromState: previous.status,
          toState,
          nodeId,
          reason,
        },
        'Execution state transition',
      );

      return execution;
    },
  });
}
