import { requireTenantContext } from '../../db/tenant-context.js';
import {
  assertPlainObject,
  assertTenantIdMatches,
  assertValidObjectId,
  runDatabaseOperation,
} from '../../db/repository-utils.js';
import { ValidationError } from '../../shared/errors/index.js';

const UPDATE_FIELDS = [
  'status',
  'startedAt',
  'completedAt',
  'output',
  'error',
  'retryCount',
  'skipReason',
];

function normalizeIdentifier(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0 || value.length > 128) {
    throw new ValidationError(`A valid ${label} is required.`);
  }

  return value.trim();
}

export function createNodeExecutionRepository(models) {
  const { NodeExecution } = models;

  if (!NodeExecution) {
    throw new TypeError('The NodeExecution model is required.');
  }

  return Object.freeze({
    async initializeForExecution(context, { executionId, workflowId, nodes }) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = normalizeIdentifier(executionId, 'execution ID');
      const normalizedWorkflowId = assertValidObjectId(workflowId, 'Workflow');

      if (!Array.isArray(nodes) || nodes.length === 0) {
        throw new ValidationError('Execution nodes are required.');
      }

      const documents = nodes.map((node, index) => ({
        tenantId,
        executionId: normalizedExecutionId,
        workflowId: normalizedWorkflowId,
        nodeId: node.id,
        nodeType: node.type,
        action: node.type === 'task' ? node.data?.action ?? null : null,
        label: node.data?.label ?? '',
        order: index,
        status: 'PENDING',
      }));

      return runDatabaseOperation(async () => {
        const inserted = await NodeExecution.insertMany(documents, { ordered: true });
        return inserted.map((item) => item.toObject());
      }, 'NodeExecution');
    },

    async updateNode(context, executionId, nodeId, updates) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = normalizeIdentifier(executionId, 'execution ID');
      const normalizedNodeId = normalizeIdentifier(nodeId, 'node ID');
      const data = assertPlainObject(updates, 'Node execution updates');
      assertTenantIdMatches(data, tenantId);
      const safeUpdates = {};

      for (const field of UPDATE_FIELDS) {
        if (Object.prototype.hasOwnProperty.call(data, field) && data[field] !== undefined) {
          safeUpdates[field] = data[field];
        }
      }

      if (Object.keys(safeUpdates).length === 0) {
        throw new ValidationError('No valid node execution fields were provided.');
      }

      return runDatabaseOperation(
        () =>
          NodeExecution.findOneAndUpdate(
            { tenantId, executionId: normalizedExecutionId, nodeId: normalizedNodeId },
            { $set: safeUpdates },
            { returnDocument: 'after', runValidators: true },
          )
            .lean()
            .exec(),
        'NodeExecution',
      );
    },

    async listByExecution(context, executionId) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = normalizeIdentifier(executionId, 'execution ID');

      return runDatabaseOperation(
        () =>
          NodeExecution.find({ tenantId, executionId: normalizedExecutionId })
            .sort({ order: 1 })
            .lean()
            .exec(),
        'NodeExecution',
      );
    },

    async skipPending(context, executionId, reason) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = normalizeIdentifier(executionId, 'execution ID');

      if (typeof reason !== 'string' || reason.trim().length === 0) {
        throw new ValidationError('A skip reason is required.');
      }

      return runDatabaseOperation(
        () =>
          NodeExecution.updateMany(
            {
              tenantId,
              executionId: normalizedExecutionId,
              status: 'PENDING',
            },
            {
              $set: {
                status: 'SKIPPED',
                skipReason: reason.trim(),
                completedAt: new Date(),
              },
            },
          ).exec(),
        'NodeExecution',
      );
    },

    async skipUnfinished(context, executionId, reason) {
      const tenantId = requireTenantContext(context);
      const normalizedExecutionId = normalizeIdentifier(executionId, 'execution ID');

      if (typeof reason !== 'string' || reason.trim().length === 0) {
        throw new ValidationError('A skip reason is required.');
      }

      return runDatabaseOperation(
        () =>
          NodeExecution.updateMany(
            {
              tenantId,
              executionId: normalizedExecutionId,
              status: { $in: ['PENDING', 'RUNNING', 'RETRY_SCHEDULED'] },
            },
            {
              $set: {
                status: 'SKIPPED',
                skipReason: reason.trim(),
                completedAt: new Date(),
              },
            },
          ).exec(),
        'NodeExecution',
      );
    },
  });
}
