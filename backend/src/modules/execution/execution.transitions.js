import { requireTenantContext } from '../../db/tenant-context.js';

const STATE_TRACE_EVENTS = Object.freeze({
  RUNNING: 'EXECUTION_STARTED',
  COMPLETED: 'EXECUTION_COMPLETED',
  FAILED: 'EXECUTION_FAILED',
  CANCELLED: 'EXECUTION_CANCELLED',
  COMPENSATING: 'SAGA_COMPENSATION_STARTED',
  COMPENSATED: 'EXECUTION_COMPLETED',
});

export function createExecutionTransitions({
  executionRepository,
  executionEventRepository,
  logger,
  tracePublisher,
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

      const eventType =
        toState === 'RUNNING' && previous.status !== 'PENDING'
          ? null
          : STATE_TRACE_EVENTS[toState];
      if (eventType) {
        tracePublisher?.publish({
          tenantId,
          executionId,
          type: eventType,
          nodeId: nodeId ?? null,
          status: execution.status,
          progress: execution.progress,
          data: {
            ...(execution.error ? { error: execution.error } : {}),
            ...(toState === 'COMPENSATING'
              ? {
                  requiredSteps: metadata.requiredCompensations ?? 0,
                  compensationStatus: 'RUNNING',
                }
              : {}),
            ...(toState === 'COMPENSATED' ? { compensationStatus: 'COMPLETED' } : {}),
            ...(toState === 'FAILED' && previous.status === 'COMPENSATING'
              ? { compensationStatus: 'PARTIAL' }
              : {}),
          },
        });
      }

      return execution;
    },
  });
}
