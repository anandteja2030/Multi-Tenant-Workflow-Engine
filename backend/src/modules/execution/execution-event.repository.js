import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { ValidationError } from '../../shared/errors/index.js';

export function createExecutionEventRepository(models) {
  const { ExecutionEvent } = models;

  if (!ExecutionEvent) {
    throw new TypeError('The ExecutionEvent model is required.');
  }

  return Object.freeze({
    async create(context, input) {
      const tenantId = requireTenantContext(context);
      const data = assertPlainObject(input, 'Execution event data');
      assertTenantIdMatches(data, tenantId);

      if (typeof data.executionId !== 'string' || data.executionId.trim().length === 0) {
        throw new ValidationError('A valid execution ID is required.');
      }

      return runDatabaseOperation(async () => {
        const document = await ExecutionEvent.create({
          tenantId,
          executionId: data.executionId.trim(),
          workflowId: assertValidObjectId(data.workflowId, 'Workflow'),
          eventType: data.eventType ?? 'STATE_TRANSITION',
          fromState: data.fromState ?? null,
          toState: data.toState,
          nodeId: data.nodeId ?? null,
          reason: data.reason ?? null,
          metadata: data.metadata ?? {},
        });
        return document.toObject();
      }, 'ExecutionEvent');
    },

    async listByExecution(context, executionId) {
      const tenantId = requireTenantContext(context);

      if (typeof executionId !== 'string' || executionId.trim().length === 0) {
        throw new ValidationError('A valid execution ID is required.');
      }

      return runDatabaseOperation(
        () =>
          ExecutionEvent.find({ tenantId, executionId: executionId.trim() })
            .sort({ createdAt: 1, _id: 1 })
            .lean()
            .exec(),
        'ExecutionEvent',
      );
    },
  });
}
